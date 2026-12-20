import SwiftUI

struct TagTitle:View {
    var title:String
    var body:some View {
        Text(title).font(.system(size:13,weight:.semibold)).foregroundStyle(Palette.muted)
    }
}
struct Definition:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var reader:Reader
    let l:Lookup
    var dictionarySource:String {l.gloss.subject == .general || l.gloss.subject == .exam ? l.gloss.origin:l.gloss.subject.label+"术语"}
    func marked()->Text {
        guard let range=l.sentence.range(of:l.term,options:.caseInsensitive) else{return Text(l.sentence)}
        let emphasis=Text(String(l.sentence[range])).bold().foregroundColor(Palette.pine)
        return Text("\(String(l.sentence[..<range.lowerBound]))\(emphasis)\(String(l.sentence[range.upperBound...]))")
    }
    var body:some View {
        let entry=reader.savedForm(l)
        let saved=workspace.saved.contains{$0.id==entry.id}
        VStack(alignment:.leading,spacing:0) {
            HStack {
                Text(dictionarySource).font(.system(size:12,weight:.medium)).padding(.horizontal,9).padding(.vertical,5).foregroundStyle(Palette.pine).background(Palette.mint,in:Capsule())
                Spacer()
                IconButton(icon:"speaker.wave.2",hint:"朗读英文"){workspace.speak(l.term)}
                IconButton(icon:saved ? "bookmark.fill":"bookmark",hint:saved ? "移出生词本":"加入生词本",active:saved,disabled:!l.known){workspace.save(entry)}
                IconButton(icon:reader.pinned ? "pin.fill":"pin",hint:reader.pinned ? "解除固定":"固定当前词条",active:reader.pinned){reader.pinned.toggle();reader.leave()}
            }.padding(.bottom,11)
            Text(l.term).font(.system(size:32,weight:.bold,design:.rounded)).tracking(-0.6).foregroundStyle(Palette.ink).lineLimit(4).minimumScaleFactor(0.65).fixedSize(horizontal:false,vertical:true).textSelection(.enabled)
            if !l.gloss.phonetic.isEmpty {
                Text(l.gloss.phonetic).font(.system(size:15)).foregroundStyle(Palette.muted).padding(.top,7)
            }
            Text(l.known ? l.gloss.zh:"正在查译…").font(.system(size:21,weight:.semibold)).foregroundStyle(Palette.pine).padding(.top,9).textSelection(.enabled)
            if !l.gloss.note.isEmpty {
                Text(l.gloss.note).font(.system(size:15)).foregroundStyle(Palette.muted).lineSpacing(6).fixedSize(horizontal:false,vertical:true).padding(.top,14)
            }
            Divider().padding(.top,23).padding(.bottom,15)
            HStack{
                TagTitle(title:"原句对照")
                Spacer()
                IconButton(icon:"speaker.wave.2",hint:"朗读原句"){workspace.speak(l.sentence)}
            }
            marked().font(.system(size:18,design:.serif)).foregroundStyle(Palette.ink).lineSpacing(5)
                .fixedSize(horizontal:false,vertical:true).padding(.top,3).textSelection(.enabled)
            Text(reader.translation ?? "正在本机翻译…").font(.system(size:16,weight:.medium)).lineSpacing(6).fixedSize(horizontal:false,vertical:true)
                .id(reader.translation).foregroundStyle(Palette.sea).frame(maxWidth:.infinity,alignment:.leading)
                .textSelection(.enabled).padding(15).background(Palette.mint.opacity(0.72),in:RoundedRectangle(cornerRadius:12)).padding(.top,14)
            HStack(spacing:5){
                Text("离线机译 · 仅供参考").font(.system(size:12)).foregroundStyle(Palette.muted)
                Spacer()
                IconButton(icon:"arrow.up",hint:"上一句"){reader.step(-1)}
                IconButton(icon:"arrow.down",hint:"下一句"){reader.step(1)}
            }.padding(.top,4)
            if l.indices.count>1,let page=reader.page?.text {
                Divider().padding(.vertical,16)
                TagTitle(title:"单独查词").padding(.bottom,10)
                ForEach(Array(l.indices),id:\.self){i in
                    if page.words.indices.contains(i) {
                        Button {reader.pinned=true;reader.choose(i,single:true)}label:{
                            HStack{
                                Text(page.words[i].text).font(.system(size:15,weight:.medium))
                                Spacer()
                                Image(systemName:"chevron.right").font(.system(size:11))
                            }.foregroundStyle(Palette.muted).frame(height:31).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }
        }.padding(.horizontal,24).padding(.vertical,20)
    }
}
struct PageGuide:View {
    @ObservedObject var reader:Reader

    var body:some View {
        VStack(alignment:.leading,spacing:15) {
            Picker("",selection:$reader.showingPageTranslation){
                Text("重点词汇").tag(false)
                Text("整页对照").tag(true)
            }.pickerStyle(.segmented).labelsHidden().controlSize(.large)
            if reader.showingPageTranslation {
                let items=reader.page?.text.sentences ?? []
                HStack{
                    TagTitle(title:"本地翻译  \(reader.pageTranslations.count) / \(items.count)")
                    Spacer()
                    if reader.pageTranslations.count<items.count {ProgressView().controlSize(.small)}
                }
                LazyVStack(alignment:.leading,spacing:14) {
                    ForEach(items.indices,id:\.self){i in
                        Button{reader.followSentence(i)}label:{
                            VStack(alignment:.leading,spacing:7) {
                                Text(items[i].text).font(.system(size:16,design:.serif)).lineSpacing(4)
                                Text(reader.pageTranslations[i] ?? "翻译中…").foregroundStyle(Palette.pine).font(.system(size:15)).lineSpacing(4)
                            }.frame(maxWidth:.infinity,alignment:.leading).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Divider()
                    }
                }
            } else {
                let list=reader.uniqueHighlights
                TagTitle(title:list.isEmpty ? "本页没有匹配的专业词，可以切到整页对照。":"识别到 \(list.count) 个重点词及短语")
                ForEach(list){item in
                    Button{reader.follow(item)}label:{
                        VStack(alignment:.leading,spacing:6) {
                            HStack{Text(item.term).font(.system(size:17,weight:.semibold));Spacer();Image(systemName:"arrow.up.left").font(.system(size:12)).foregroundStyle(Palette.muted)}
                            Text(item.gloss.zh).font(.system(size:15)).foregroundStyle(Palette.pine)
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    Divider()
                }
            }
        }.padding(22)
    }
}
struct BookView:View {
    @EnvironmentObject var workspace:Workspace
    var body:some View {
        if workspace.saved.isEmpty {
            ContentUnavailableView("还没有收藏的词",systemImage:"bookmark",description:Text("在查词页点书签，保存单词和它所在的原句。"))
        } else {
            LazyVStack(alignment:.leading,spacing:16){
                TagTitle(title:"\(workspace.saved.count) 个生词 · 存于本机")
                ForEach(workspace.saved){e in
                    VStack(alignment:.leading,spacing:7) {
                        HStack{
                            Text(e.term).font(.system(size:19,weight:.semibold))
                            Spacer()
                            IconButton(icon:"speaker.wave.2",hint:"朗读"){workspace.speak(e.term)}
                            IconButton(icon:"bookmark.fill",hint:"取消收藏",active:true){workspace.save(e)}
                        }
                        Text(e.gloss.zh).font(.system(size:16,weight:.medium)).foregroundStyle(Palette.pine)
                        Text(e.sentence).font(.system(size:15,design:.serif)).lineSpacing(3).textSelection(.enabled)
                        Text(e.source).font(.system(size:12)).lineLimit(2).foregroundStyle(Palette.muted)
                    }
                    Divider()
                }
            }.padding(23)
        }
    }
}
struct RailView:View {
    @EnvironmentObject var workspace:Workspace
    @ObservedObject var reader:Reader
    var body:some View {
        VStack(spacing:0){
            HStack(spacing:3) {
                ForEach(Rail.allCases,id:\.self){ tab in
                    let active=reader.rail==tab
                    Button { reader.rail=tab;reader.leave() } label:{
                        HStack(spacing:6){
                            Image(systemName:tab == .word ? "text.magnifyingglass":tab == .page ? "doc.text":"bookmark")
                            Text(tab.rawValue)
                        }.font(.system(size:14,weight:active ? .semibold:.regular))
                            .frame(maxWidth:.infinity).frame(height:37)
                            .foregroundStyle(active ? Palette.pine:Palette.muted)
                            .background(active ? Palette.mint:Color.clear,in:RoundedRectangle(cornerRadius:10))
                            .contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }.frame(height:64).padding(.horizontal,15)
            Divider()
            ScrollView {
                switch reader.rail {
                case .word:
                    if let lookup=reader.active{ Definition(reader:reader,l:lookup).id(lookup.id+"|"+lookup.sentence) }
                    else if reader.loading.isEmpty {
                        ContentUnavailableView("没有识别到英文",systemImage:"viewfinder",description:Text("试试上方的「识别图片」，或翻到文字较清晰的一页。"))
                    }
                case .page:PageGuide(reader:reader)
                case .book:BookView()
                }
            }
            Spacer(minLength:0);Divider()
            HStack(spacing:8){
                Image(systemName:reader.pinned ? "pin.fill":"cursorarrow.rays").foregroundStyle(Palette.pine)
                Text(reader.rail == .page ? "点击任一词条，回到原句查阅":reader.rail == .book ? "只保存你点过书签的词条":reader.pinned ? "已固定，点图钉或按 Esc 解除":workspace.hoverMode ? "悬停查词，单击固定释义":"单击英文即可查看释义")
                    .font(.system(size:13)).foregroundStyle(Palette.muted)
                Spacer()
            }.padding(.horizontal,23).frame(height:56)
        }.background(.white).foregroundStyle(Palette.ink)
    }
}
