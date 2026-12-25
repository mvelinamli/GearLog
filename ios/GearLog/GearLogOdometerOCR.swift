import Foundation
import UIKit
import Vision

@objc(GearLogOdometerOCR)
final class GearLogOdometerOCR: NSObject {
  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc(recognizeTextFromImage:resolver:rejecter:)
  func recognizeTextFromImage(
    _ localUri: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let url = URL(string: localUri), url.isFileURL else {
      reject("INVALID_URI", "Yalnızca cihaz içi dosya URL'leri desteklenir.", nil)
      return
    }

    DispatchQueue.global(qos: .userInitiated).async {
      guard let image = UIImage(contentsOfFile: url.path),
            let cgImage = image.cgImage else {
        reject("IMAGE_LOAD_FAILED", "Yerel görsel okunamadı.", nil)
        return
      }

      let request = VNRecognizeTextRequest { req, error in
        if let error = error {
          reject("OCR_FAILED", error.localizedDescription, error)
          return
        }

        let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
        let lines = observations.compactMap { $0.topCandidates(1).first?.string }
        resolve(lines.joined(separator: "\n"))
      }

      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = false

      let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
      do {
        try handler.perform([request])
      } catch {
        reject("OCR_PERFORM_FAILED", error.localizedDescription, error)
      }
    }
  }
}
