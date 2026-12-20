import Foundation

/// Persistent project-local worker. Its standard input is a pipe, never a network socket.
final class Offline {
    static let shared=Offline()
    private let queue=DispatchQueue(label:"app.studylens.translator",qos:.userInitiated)
    private var process:Process?
    private var input:FileHandle?
    private var output:FileHandle?
    private var memo=[String:String]()
    private var lastUse:Date = .distantPast
    private var idleTimer:DispatchSourceTimer?
    private let script:URL
    init(root:URL?=nil) {
        let base=root ?? Bundle.main.resourceURL ?? URL(fileURLWithPath:"Resources")
        script=base.appendingPathComponent("Offline/engine.py")
        let timer=DispatchSource.makeTimerSource(queue:queue)
        timer.schedule(deadline:.now()+90,repeating:45)
        timer.setEventHandler { [weak self] in
            if let self,Date().timeIntervalSince(self.lastUse)>180 {self.reset()}
        }
        idleTimer=timer
        timer.resume()
    }
    private func launch()throws {
        if process?.isRunning == true {return}
        reset()
        let p=Process(), send=Pipe(), response=Pipe()
        p.executableURL=script.deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("python/bin/python3.12")
        p.arguments=["-IBS",script.path]
        p.environment=["PATH":"/usr/bin:/bin","HOME":NSHomeDirectory(),"LANG":"en_US.UTF-8","VECLIB_MAXIMUM_THREADS":"4","OMP_NUM_THREADS":"4"]
        p.standardInput=send;p.standardOutput=response;p.standardError=FileHandle.nullDevice
        try p.run()
        process=p;input=send.fileHandleForWriting;output=response.fileHandleForReading
    }
    private func reset(){
        try? input?.close();try? output?.close()
        if let p=process,p.isRunning {p.terminate()}
        input=nil;output=nil;process=nil
    }
    func stop(){queue.async{self.reset()}}
    private func run(_ texts:[String],course:Course)throws->[String] {
        try launch()
        guard let input,let output,let p=process else {throw LocalFailure.worker}
        let body:[String:Any]=["texts":texts,"domain":course.rawValue]
        var bytes=try JSONSerialization.data(withJSONObject:body);bytes.append(10)
        let timeout=DispatchWorkItem{ [weak p] in if let p, p.isRunning {p.terminate()} }
        DispatchQueue.global().asyncAfter(deadline:.now()+15,execute:timeout)
        defer{timeout.cancel()}
        try input.write(contentsOf:bytes)
        var data=Data()
        repeat {
            let more=output.availableData
            guard !more.isEmpty, data.count<2_000_000 else {throw LocalFailure.worker}
            data.append(more)
        } while data.last != 10
        guard let dict=try JSONSerialization.jsonObject(with:data) as? [String:Any], let translated=dict["texts"] as? [String],translated.count==texts.count else {throw LocalFailure.worker}
        return translated
    }
    enum LocalFailure:Error {case worker}
    func translate(_ texts:[String],course:Course,completion:@escaping([String])->Void) {
        queue.async {
            let values=texts.map { $0.sub(#"^\s*[•◦●▪►➢❖■◆]\s*"#,"").clean }
            let keys=values.map{course.rawValue+"\n"+$0}
            var result = keys.map{self.memo[$0] ?? ""}
            let todo=values.indices.filter{result[$0].isEmpty && !values[$0].isEmpty}
            self.lastUse=Date()
            if !todo.isEmpty {
                do {
                    let translated=try self.run(todo.map{values[$0]},course:course)
                    if self.memo.count>1100 {self.memo.removeAll(keepingCapacity:true)}
                    for (index,out) in zip(todo,translated) where !out.isEmpty {
                        self.memo[keys[index]]=out
                        result[index]=out
                    }
                } catch {self.reset()}
            }
            let completed=result
            DispatchQueue.main.async{completion(completed)}
        }
    }
}
