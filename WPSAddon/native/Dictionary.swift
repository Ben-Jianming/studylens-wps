import CoreServices
import Foundation

// A single word arrives on stdin. Only short Chinese senses and pronunciation
// go back to the local pane. No command-line text, files, or online lookup.
func matches(_ pattern: String, text: String) -> [String] {
    guard let expression = try? NSRegularExpression(pattern: pattern) else {return []}
    let ns = text as NSString
    return expression.matches(in: text,range: NSRange(location: 0, length: ns.length))
        .map { ns.substring(with: $0.range) }
}

func lookup(_ word: String) -> [String:String]? {
    let range = CFRange(location:0,length:(word as NSString).length)
    guard let entry = DCSCopyTextDefinition(nil, word as CFString, range)?.takeRetainedValue() as String? else {return nil}
    let sections = entry.components(separatedBy:CharacterSet(charactersIn:"①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳"))
    var senses = [String]()
    for section in sections {
        let sense = section.components(separatedBy:"▸")[0]
        if let zh = matches(#"[\p{Han}][\p{Han}…、，（）/]*"#,text:sense).first,
           !senses.contains(zh),zh.count<42 {senses.append(zh)}
        if senses.count == 3 {break}
    }
    guard !senses.isEmpty else {return nil}
    var answer=["zh":senses.joined(separator:"、")]
    if let sound=matches(#"BrE [^,|▸\r\n]+"#,text:entry).first {
        let ipa=sound.dropFirst(4).trimmingCharacters(in:.whitespaces)
        if !ipa.isEmpty && ipa.count<55 {answer["ipa"]="/"+ipa+"/"}
    }
    return answer
}
let input=FileHandle.standardInput.readData(ofLength:300)
if let word=String(data:input,encoding:.utf8),word.utf16.count<=80,
   word.range(of:#"^[a-zA-Z][a-zA-Z'’-]*$"#,options:.regularExpression) != nil {
    let value=lookup(word) ?? lookup(word.lowercased()) ?? [:]
    if let data=try? JSONSerialization.data(withJSONObject:value){
        FileHandle.standardOutput.write(data)
    }
}
