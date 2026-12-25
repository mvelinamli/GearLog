#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(GearLogOdometerOCR, NSObject)

RCT_EXTERN_METHOD(recognizeTextFromImage:(NSString *)localUri
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
