import Foundation
import Metal
let args = CommandLine.arguments
guard let device=MTLCreateSystemDefaultDevice() else {fatalError("Metal device not available")}
let queue=device.makeCommandQueue()!
let lib=try device.makeLibrary(source:String(contentsOfFile:args[1],encoding:.utf8),options:nil)
let pipeline=try device.makeComputePipelineState(function:lib.makeFunction(name:"camera")!)
let width=Int(args[3])!, height=width*16/9
let count=width*height*4
let output=device.makeBuffer(length:count,options:.storageModeShared)!
let frames=args[4].split(separator:",").flatMap { part -> [Int] in
  let fields=part.split(separator:":").map{Int($0)!}
  return fields.count == 1 ? fields : Array(fields.first!...fields.last!)
}
let start=Date()
for (k,i) in frames.enumerated() {
  autoreleasepool {
    var info=SIMD4<Float>(Float(args[2])!,Float(i)/24,Float(width),Float(args[5])!)
    let command=queue.makeCommandBuffer()!
    let encoder=command.makeComputeCommandEncoder()!
    encoder.setComputePipelineState(pipeline)
    encoder.setBuffer(output,offset:0,index:0)
    encoder.setBytes(&info,length:16,index:1)
    encoder.dispatchThreads(MTLSize(width:width,height:height,depth:1),threadsPerThreadgroup:MTLSize(width:16,height:8,depth:1))
    encoder.endEncoding()
    command.commit()
    command.waitUntilCompleted()
    if let error=command.error {fatalError(error.localizedDescription)}
    FileHandle.standardOutput.write(Data(bytesNoCopy:output.contents(),count:count,deallocator:.none))
    if k % 16 == 15 || k+1 == frames.count {
      FileHandle.standardError.write(Data("\(k+1) frames in \(String(format:"%.2f",Date().timeIntervalSince(start)))s\n".utf8))
    }
  }
}
