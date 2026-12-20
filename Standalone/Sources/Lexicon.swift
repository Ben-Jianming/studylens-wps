import AppKit
import CoreServices

enum Course:String, Codable, CaseIterable {
    case general, db, os, java, math, exam
    var label: String {
        switch self {
        case .general: return "通用英语"
        case .db: return "数据库"
        case .os: return "计算机系统"
        case .java: return "Java 编程"
        case .math: return "数学与统计"
        case .exam: return "考试用语"
        }
    }
    static let academic:[Course] = [.db,.os,.java,.math]
    static let hints:[Course:[String]] = [
        .db:["relational databases","database","foreign key","primary key","normalisation","normalization","functional depend","sql","schema","relation","table","tuple","attribute","entity","query","transaction","keys","redundancy"],
        .os:["computer architecture","operating system","thread","deadlock","critical section","mutual exclusion","page fault","binary","register","hardware","assembly","ram","cache","processor","cpu","processes","synchroniz","virtual memory","memory hierarchy","instruction","computer systems","holds the lock","critical region","context switch"],
        .java:["java programming","java","polymorphism","subclass","method","inheritance","interface","class","extends","implements","constructor","recursion","overrid","overload","object","array"],
        .math:["discrete mathematics","discrete","probability","sample mean","expected value","variance","distribution","standard deviation","disjoint","equivalence","statistics","random variable","set theory","reflexive","transitive","predicate","proposition","subset","quantifier","set of ordered pairs"]
    ]
    static func infer(_ context:String, fallback:Course = .general) -> Course {
        let str = context.lowercased()
        var best = fallback, highest = fallback == .general ? 0 : 1
        for course in academic {
            let words = hints[course]!
            var score = 0
            for (index,word) in words.enumerated() where str.contains(word) {
                if index == 0 { score += 18 }
                else if word.count < 4 && !str.matches("\\b\(word)\\b") { continue }
                else { score += word.contains(" ") || index < 5 ? 4 : 1 }
            }
            if score > highest { highest=score; best=course }
        }
        return best
    }
}
extension String {
    var clean:String { trimmingCharacters(in:.whitespacesAndNewlines) }
    var key:String { lowercased().replacingOccurrences(of:"’",with:"'").replacingOccurrences(of:"‑",with:"-") }
    func matches(_ pattern:String)->Bool { range(of:pattern,options:.regularExpression) != nil }
    func sub(_ pattern:String,_ replacement:String)->String {
        replacingOccurrences(of:pattern,with:replacement,options:.regularExpression)
    }
    func groups(_ pattern:String)->[String] {
        guard let re = try? NSRegularExpression(pattern:pattern) else { return [] }
        let ns=self as NSString
        return re.matches(in:self,range:NSRange(location:0,length:ns.length)).map{ ns.substring(with:$0.range) }
    }
}
struct WordBox {
    var text:String
    var rect:CGRect                 // top-left origin, normalized to page
    var sentence:Int
    var start:Int = 0
    var key:String { text.key }
}
struct Passage {
    var text:String
    var words:Range<Int>
}
struct Gloss: Codable,Equatable {
    var zh:String
    var note:String
    var subject:Course
    var origin:String = "课程词库"
    var phonetic:String = ""
}
struct Lookup:Identifiable {
    var term:String
    var gloss:Gloss
    var indices:Range<Int>
    var sentence:String
    var course:Course
    var id: String { "\(course.rawValue)#\(term.key)#\(indices.lowerBound)" }
    var known:Bool { !gloss.zh.isEmpty }
}
struct WordPage {
    var words:[WordBox]
    var sentences:[Passage]
    var course:Course
    var aspect:CGFloat = 1
    var empty:Bool { words.isEmpty }
    /// A screen crop can include multiple pages. Keep the local column as
    /// context and give strong cues in the selected sentence final priority.
    func focusedCourse(at index:Int) -> Course {
        guard words.indices.contains(index) else {return course}
        let entry=words[index]
        let selected=sentences[entry.sentence]
        func bounds(_ passage:Passage)->CGRect {
            words[passage.words].reduce(CGRect.null){$0.union($1.rect)}
        }
        let box=bounds(selected)
        let nearby=sentences.compactMap { other -> String? in
            let row=bounds(other)
            let overlap=min(row.maxX,box.maxX)-max(row.minX,box.minX)
            guard overlap >= min(box.width,row.width)*0.35,
                  abs(row.midY-entry.rect.midY)<=entry.rect.height*7 else {return nil}
            return other.text
        }
        let local=Course.infer(nearby.joined(separator:" "),fallback:course)
        return Course.infer(selected.text,fallback:local)
    }
    func screenLookup(at index:Int,manual:Course?=nil)->Lookup? {
        guard words.indices.contains(index) else {return nil}
        var scoped=self
        scoped.course=manual ?? focusedCourse(at:index)
        return Lexicon.shared.resolve(scoped,at:index)
    }
    func hit(_ pt:CGPoint, tolerance:CGFloat=0.002)->Int? {
        if let index=words.firstIndex(where:{ $0.rect.contains(pt) }) { return index }
        var best: Int?, dist = CGFloat.infinity
        for (i,w) in words.enumerated() where w.rect.insetBy(dx:-tolerance,dy:-tolerance*aspect).contains(pt) {
            let d = hypot(max(0,abs(w.rect.midX-pt.x)-w.rect.width/2)*aspect, max(0,abs(w.rect.midY-pt.y)-w.rect.height/2))
            if d<dist { dist=d; best=i }
        }
        return best
    }
}
final class Lexicon {
    static let shared=Lexicon()
    private var items:[String:[Gloss]] = [:]
    private var cache:[String:Gloss] = [:]
    private var longest=1
    static let unknown=Gloss(zh:"",note:"",subject:.general,origin:"未收录")
    init(url: URL? = Bundle.main.url(forResource:"Terms",withExtension:"txt")) {
        let file=url ?? URL(fileURLWithPath:"Resources/Terms.txt")
        let content = (try? String(contentsOf:file, encoding:.utf8)) ?? ""
        for line in content.components(separatedBy:.newlines) where !line.hasPrefix("#") {
            let split=line.components(separatedBy:"|")
            guard split.count>=3, let tag=Course(rawValue:split[0]) else {continue}
            let entry=Gloss(zh:split[2],note:split.count>3 ? split[3]:"",subject:tag,origin:tag == .general ? "基础词库" : tag == .exam ? "考试用语" : "课程词库")
            for alias in split[1].components(separatedBy:",") {
                items[alias.key, default:[]].append(entry)
                longest=max(longest,alias.split(separator:" ").count)
            }
        }
    }
    var entryCount:Int {items.count}
    func known(_ key:String,course:Course,sentence:String)->Gloss? {
        if ["true","false"].contains(key),sentence.key.matches(#"\b(statements?|assertions?|propositions?|following|necessarily)\b"#) {
            return Gloss(zh:key=="true" ? "正确的、成立的" : "错误的、不成立的",note:"这里在判断陈述是否成立。",subject:.exam,origin:"语境词义")
        }
        guard let list = items[key] else { return nil }
        if key=="mean" && sentence.key.matches(#"\b(does|do|did|would|can|could|you|they|we)\b.*\bmean\b"#) { return list.first{$0.subject == .general} }
        if key=="processes" && sentence.key.matches(#"\b(cpu|processor|computer|system|program|it)\s+processes\s+"#) {return Gloss(zh:"处理",note:"这里是动词，说明如何处理数据或指令。",subject:.general,origin:"语境词义")}
        if key=="process" && sentence.key.matches(#"\b(to|must|can|will)\s+process\b"#) {return Gloss(zh:"处理",note:"",subject:.general,origin:"语境词义")}
        if let hit=list.first(where:{ $0.subject == course }) { return hit }
        if let hit=list.first(where:{ $0.subject == .exam || $0.subject == .general }) {return hit}
        if list.count==1 && (key.contains(" ") || (key.count>5 && !["relation","register","memory","column","return","access","attribute","reference","references","groups","argument","processes","instance","object","interface","transaction","compiler","normalization","normalisation","distinct","variance","element","function","threads","thread","independent","consistency"].contains(key))) { return list[0] }
        return nil
    }
    func resolve(_ page:WordPage, at idx:Int, single:Bool=false, localOnly:Bool=false) -> Lookup? {
        guard page.words.indices.contains(idx) else {return nil}
        let word=page.words[idx], context=page.sentences[word.sentence]
        let scope=page.course
        let limit=single ? 1 : min(longest,context.words.count)
        for size in stride(from:limit,through:1,by:-1) {
            let first=max(context.words.lowerBound,idx-size+1)
            let last=min(idx,context.words.upperBound-size)
            guard first<=last else {continue}
            for start in first...last {
                let r=start..<(start+size)
                let term=page.words[r].map(\.text).joined(separator:" ")
                if size>1 {
                    let a=page.words[start],b=page.words[start+size-1]
                    let ns=context.text as NSString
                    let end=b.start+(b.text as NSString).length
                    if end<=ns.length && end>a.start && ns.substring(with:NSRange(location:a.start,length:end-a.start)).matches("[,;:.!?]") {continue}
                }
                if let entry=known(term.key,course:scope,sentence:context.text) {
                    return Lookup(term:term,gloss:entry,indices:r,sentence:context.text,course:scope)
                }
            }
        }
        if localOnly {return nil}
        return Lookup(term:word.text,gloss:dictionary(word.text),indices:idx..<(idx+1),sentence:context.text,course:scope)
    }
    func highlights(_ page:WordPage) -> [Lookup] {
        var r=[Lookup](), i=0
        while i<page.words.count {
            if let l=resolve(page,at:i,localOnly:true),l.gloss.subject != .general {
                r.append(l);i=max(i+1,l.indices.upperBound)
            } else {i += 1}
        }
        return r
    }
    func dictionary(_ text:String)->Gloss {
        if let old=cache[text.key] {return old}
        guard text.count<90, let d=DCSCopyTextDefinition(nil,text as CFString,CFRange(location:0,length:(text as NSString).length))?.takeRetainedValue() as String? else {return Self.unknown}
        let ipa=d.groups(#"BrE [^,|▸]+"#).first.map{"/"+$0.dropFirst(4).description.clean+"/"} ?? ""
        let entries=d.components(separatedBy:CharacterSet(charactersIn:"①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳"))
        var results=[String]()
        for piece in entries {
            let main=piece.components(separatedBy:"▸")[0]
            let parts=main.groups(#"[\p{Han}][\p{Han}…、，（）/]*"#)
            if let zh=parts.first, !results.contains(zh),zh.count<42 {results.append(zh)}
            if results.count==4 {break}
        }
        if results.isEmpty,let simple=d.groups(#"\p{Han}{1,18}"#).first {results=[simple]}
        guard !results.isEmpty else {return Self.unknown}
        let entry=Gloss(zh:results.prefix(3).joined(separator:"、"),note:"",subject:.general,origin:"Mac 词典",phonetic:ipa)
        if cache.count>2600 {cache.removeAll(keepingCapacity:true)}
        cache[text.key]=entry
        return entry
    }
}
