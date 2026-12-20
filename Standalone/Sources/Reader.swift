import AppKit
import SwiftUI

struct Saved:Identifiable,Codable {
    let term:String
    let gloss:Gloss
    let sentence:String
    let course:Course
    let source:String
    var id:String {course.rawValue+"|"+term.key+"|"+gloss.zh}
}
enum Rail:String,CaseIterable {case word="查词",page="本页",book="生词本"}
/// One independent reading session per tab. Files are loaded on first use.
final class Reader: ObservableObject, Identifiable {
    let id = UUID()
    let file: URL
    let demo: Bool
    var title: String { demo ? "示例课件" : file.deletingPathExtension().lastPathComponent }
    var location: String {
        let folder = file.deletingLastPathComponent()
        if folder.lastPathComponent.lowercased().hasPrefix("week") {
            return folder.deletingLastPathComponent().lastPathComponent + " / " + folder.lastPathComponent
        }
        return folder.lastPathComponent
    }
    private weak var lens: ScreenLens?
    private var isCurrent: Bool { lens != nil }
    @Published var showingPageTranslation = false {
        didSet { if oldValue != showingPageTranslation { updatePageTranslation() } }
    }
    var scrollOffset = CGPoint.zero
    private var resumePage: (number: Int, ocr: Bool)?
    private var resumeWord: (index: Int, word: String, single: Bool, pinned: Bool)?
    // Rapid switching must not start an unbounded number of Office processes.
    // Each new document is created and first rendered in a single operation.
    private static let loader: OperationQueue = {
        let queue = OperationQueue()
        queue.name = "app.studylens.open"
        queue.qualityOfService = .userInitiated
        queue.maxConcurrentOperationCount = 2
        return queue
    }()
    private var loadWork: Operation?
    init(file: URL, demo: Bool = false) {
        self.file = file
        self.demo = demo
    }
    let localPreview=ScreenLens()
    private var localIndex:Int?
    @Published var previewing=false
    func trackReader(_ pt:CGPoint) {
        guard isCurrent else { return }
        localIndex=page?.text.hit(pt)
        previewFlags(NSEvent.modifierFlags)
    }
    func previewFlags(_ flags:NSEvent.ModifierFlags){
        if isCurrent, flags.contains(.option) && flags.intersection([.command,.control]).isEmpty,
           let i=localIndex,let data=page?.text,let look=Lexicon.shared.resolve(data,at:i) {
            if !previewing{previewing=true}
            localPreview.preview(look,at:NSEvent.mouseLocation,expanded:flags.contains(.shift))
        }else if previewing{
            previewing=false;localPreview.clear()
        }
    }
    let queue=DispatchQueue(label:"app.studylens.documents",qos:.userInitiated)
    @Published var doc:StudyDocument?
    @Published var page:CanvasPage?
    @Published var index=0
    @Published var loading=""
    @Published var error:String?
    @Published var zoom:CGFloat=1
    @Published var rail=Rail.word {
        didSet { if oldValue != rail { updatePageTranslation() } }
    }
    @Published var pinned=false
    @Published var pointer:Int?
    @Published var active:Lookup?
    @Published var translation:String?
    @Published var pageTranslations=[Int:String]()
    @Published var highlights=[Lookup]()
    @Published var manual:Course? {
        didSet{lens?.courseOverride=manual; if page != nil { reclassify() }}
    }
    private var initialCourse:Course = .general
    private var requestedPage:Int?
    private var requestedOCR=false
    private var renderWork:DispatchWorkItem?
    func turn(_ delta:Int) {
        guard loading.isEmpty || requestedPage != nil else {return}
        go((requestedPage ?? index) + delta)
    }
    private var revision=0,selection=0,translationBatch=0
    private var pending:DispatchWorkItem?
    private var pendingWord:Int?
    private var pendingSingle=false
    private var cache=[Int:CanvasPage]()
    private var ocr=false
    private var suggestedIndex=0
    private var deferred:DispatchWorkItem?
    var pageName:String { "\(doc?.title ?? "") · 第 \(index+1) 页" }
    var course:Course {page?.text.course ?? .general}
    var isOCR:Bool {ocr}
    var uniqueHighlights:[Lookup] {
        var seen=Set<String>()
        return highlights.filter{seen.insert($0.term.key).inserted}
    }
    func activate(lens: ScreenLens) {
        self.lens = lens
        loadWork?.queuePriority = .high
        lens.courseOverride = manual
        if doc == nil && loading.isEmpty && error == nil {
            reload()
        } else if let current = active, (translation == nil || !current.known) {
            choose(current.indices.lowerBound, single: current.indices.count == 1)
        }
        updatePageTranslation()
    }

    func deactivate() {
        lens = nil
        loadWork?.queuePriority = .low
        leave()
        deferred?.cancel()
        selection += 1
        translationBatch += 1
        // Back/forward cache belongs only to the front tab.
        cache = cache.filter { $0.key == index }
    }

    /// Keep a lightweight reading position while releasing the PDF and
    /// full-resolution images for a tab that has fallen out of the recent set.
    func unload() {
        deactivate()
        revision += 1
        renderWork?.cancel()
        loadWork?.cancel()
        renderWork = nil
        loadWork = nil
        if let target = requestedPage {
            resumePage = (target, requestedOCR)
            resumeWord = nil
        } else if let page {
            resumePage = (index, ocr)
            if let active, let i = active.indices.first, page.text.words.indices.contains(i) {
                resumeWord = (i, page.text.words[i].text, active.indices.count == 1, pinned)
            } else { resumeWord = nil }
        }
        requestedPage = nil
        cache.removeAll()
        page = nil
        doc = nil
        highlights = []
        active = nil
        translation = nil
        pageTranslations = [:]
        loading = ""
        error = nil
    }

    func reload() {
        renderWork?.cancel()
        loadWork?.cancel()
        requestedPage = nil
        revision += 1
        let r = revision
        let target = resumePage ?? (number: index, ocr: ocr)
        let file = self.file, demo = self.demo
        loading = ["ppt","pptx","doc","docx"].contains(file.pathExtension.lowercased())
            ? "正在本机生成阅读副本…" : "正在读取文档…"
        error = nil
        leave()
        let work = BlockOperation { [weak self] in
            do {
                let d = try StudyDocument(file: file, demo: demo)
                let i = min(max(0, target.number), d.count - 1)
                let p = try d.render(i, ocr: target.ocr)
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.revision == r else { return }
                    self.loadWork = nil
                    self.cache = target.ocr ? [:] : [i:p]
                    self.doc = d
                    self.publish(p, at: i, ocr: target.ocr)
                }
            } catch { self?.fail(error,r) }
        }
        loadWork = work
        Self.loader.addOperation(work)
    }
    private func fail(_ problem:Error,_ r:Int) {
        DispatchQueue.main.async{guard self.revision==r else{return};self.requestedPage=nil;self.renderWork=nil;self.loadWork=nil;self.loading="";self.error=problem.localizedDescription}
    }
    func go(_ n:Int,ocr:Bool=false) {
        guard let doc,n>=0,n<doc.count else{return}
        renderWork?.cancel();loadWork?.cancel();loadWork=nil;requestedPage=n;requestedOCR=ocr;error=nil
        revision+=1;let r=revision
        leave()
        if !ocr,let old=cache[n]{publish(old,at:n,ocr:false);return}
        loading=ocr ? "正在识别图片中的英文…":"正在载入第 \(n+1) 页…"
        let work=DispatchWorkItem { [weak self] in
            guard let self else{return}
            do{
                let p=try doc.render(n,ocr:ocr)
                DispatchQueue.main.async {
                    guard self.revision==r else{return}
                    if !ocr {
                        self.cache=self.cache.filter{abs($0.key-n)<=1}
                        self.cache[n]=p
                    }
                    self.publish(p,at:n,ocr:ocr)
                }
            } catch { self.fail(error,r) }
        }
        renderWork=work
        queue.async(execute:work)
    }
    private func publish(_ p:CanvasPage,at n:Int,ocr:Bool) {
        requestedPage=nil;renderWork=nil
        if index != n { scrollOffset = .zero }
        self.ocr=ocr;index=n;loading="";initialCourse=p.text.course
        page=p;reclassify()
        if let saved = resumeWord, resumePage?.number == n,
           p.text.words.indices.contains(saved.index), p.text.words[saved.index].text == saved.word {
            choose(saved.index, single: saved.single)
            pinned = saved.pinned
        }
        resumeWord = nil
        resumePage = nil
    }
    private func reclassify(){
        guard var p=page else{return}
        translationBatch+=1;selection+=1;deferred?.cancel();pending?.cancel();pendingWord=nil
        pointer=nil;active=nil;translation=nil;pinned=false;pageTranslations=[:]
        p.text.course=manual ?? initialCourse;page=p
        highlights=Lexicon.shared.highlights(p.text)
        let targets=["foreign key","critical section","method overloading","not necessarily"]
        let focus=(doc?.demo == true && index<targets.count) ? highlights.first(where:{$0.term.key==targets[index]}) : nil
        suggestedIndex=(focus ?? highlights.first(where:{$0.indices.count>1}) ?? highlights.first)?.indices.lowerBound ?? 0
        choose(suggestedIndex)
        updatePageTranslation()
    }
    func point(_ position:CGPoint?,immediate:Bool=false,hoverMode:Bool=true) {
        guard isCurrent,loading.isEmpty,let text=page?.text,let pt=position,let i=text.hit(pt) else {leave();return}
        let single=NSEvent.modifierFlags.contains(.shift) && !NSEvent.modifierFlags.contains(.option)
        if !immediate && (pinned || !hoverMode || rail != .word) {return}
        guard pendingWord != i || pendingSingle != single || immediate else{return}
        pending?.cancel();pendingWord=i;pendingSingle=single
        let work=DispatchWorkItem{ [weak self] in
            guard let self else{return}
            self.pointer=i;self.choose(i,single:single)
        }
        pending=work
        if immediate {work.perform()} else {DispatchQueue.main.asyncAfter(deadline:.now()+0.124,execute:work)}
    }
    func leave() {
        pending?.cancel();pendingWord=nil;pointer=nil;localIndex=nil
        if previewing{previewing=false;localPreview.clear()}
    }
    func click(_ pt:CGPoint) {
        guard let text=page?.text,let i=text.hit(pt) else { pinned=false;leave();return }
        let same=pinned && active?.indices.contains(i)==true
        rail = .word;pinned = !same
        point(pt,immediate:true)
    }
    func choose(_ i:Int,single:Bool=false) {
        guard let data=page?.text,let q=Lexicon.shared.resolve(data,at:i,single:single) else {return}
        selection+=1
        let token=selection
        let old=active
        active=q
        let sentenceIndex=data.words[i].sentence
        if q.sentence != old?.sentence || q.course != old?.course {translation=pageTranslations[sentenceIndex]}
        deferred?.cancel()
        let task=DispatchWorkItem{ [weak self] in
            guard let self,self.isCurrent,self.selection==token else{return}
            let needsTranslation=self.translation == nil
            var values=[String]()
            if !q.known {values.append(q.term)}
            if needsTranslation {values.append(q.sentence)}
            guard !values.isEmpty else{return}
            Offline.shared.translate(values,course:q.course){ [weak self] results in
                guard let self,self.isCurrent,self.selection==token else{return}
                if !q.known {
                    var update=q
                    let raw=results.first ?? ""
                    update.gloss=Gloss(zh:raw.key != q.term.key && !raw.isEmpty ? raw:"暂未找到中文释义",note:"",subject:.general,origin:"离线机译")
                    self.active=update
                }
                if needsTranslation {
                    let value=results.last ?? ""
                    self.translation=value.isEmpty ? "未能翻译这句，请尝试较短的原文。":value
                    if !value.isEmpty {self.pageTranslations[sentenceIndex]=value}
                }
            }
        }
        deferred=task;DispatchQueue.main.asyncAfter(deadline:.now()+0.095,execute:task)
    }
    func follow(_ hit:Lookup) {rail = .word;pinned=true;leave();choose(hit.indices.lowerBound)}
    func followSentence(_ i:Int){
        guard let data=page?.text,data.sentences.indices.contains(i) else{return}
        let range=data.sentences[i].words
        let idx=highlights.first(where:{range.contains($0.indices.lowerBound)})?.indices.lowerBound ?? range.lowerBound
        rail = .word;pinned=true;leave();choose(idx)
    }
    private func updatePageTranslation() {
        if isCurrent && rail == .page && showingPageTranslation && page != nil {
            translatePage()
        } else {
            translationBatch += 1
        }
    }

    func translatePage() {
        translationBatch+=1
        guard isCurrent,let data=page?.text else{return}
        let missing=data.sentences.indices.filter{pageTranslations[$0] == nil}
        batch(missing,token:translationBatch)
    }
    private func batch(_ indices:[Int],token:Int) {
        guard token==translationBatch,let data=page?.text,!indices.isEmpty else{return}
        let next=Array(indices.prefix(4))
        Offline.shared.translate(next.map{data.sentences[$0].text},course:data.course){ [weak self] values in
            guard let self,token==self.translationBatch else{return}
            for (i,v) in zip(next,values) {self.pageTranslations[i]=v.isEmpty ? "未能翻译":v}
            if let l=self.active,let i=l.indices.first {self.translation=self.pageTranslations[data.words[i].sentence]}
            self.batch(Array(indices.dropFirst(next.count)),token:token)
        }
    }
    func savedForm(_ l:Lookup)->Saved {Saved(term:l.term,gloss:l.gloss,sentence:l.sentence,course:l.course,source:pageName)}
    func step(_ by:Int) {
        guard let data=page?.text,!data.words.isEmpty else{return}
        let i=active.map{data.words[$0.indices.lowerBound].sentence} ?? 0
        followSentence(max(0,min(i+by,data.sentences.count-1)))
    }
}
