#import <Foundation/Foundation.h>
#import <Vision/Vision.h>

// A JPEG arrives on stdin; recognized label lines leave on stdout.
int main(void) {
    @autoreleasepool {
        NSData *data = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        request.usesLanguageCorrection = NO;
        NSError *error = nil;
        NSArray<NSString *> *supported = [request supportedRecognitionLanguagesAndReturnError:&error];
        NSMutableArray<NSString *> *languages = [NSMutableArray arrayWithObject:@"en-US"];
        if ([supported containsObject:@"th-TH"]) [languages addObject:@"th-TH"];
        request.recognitionLanguages = languages;
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:data options:@{}];
        if (![handler performRequests:@[request] error:&error]) {
            fputs("Vision could not read the captured frame.\n", stderr);
            return 1;
        }
        for (VNRecognizedTextObservation *item in request.results) {
            VNRecognizedText *line = [[item topCandidates:1] firstObject];
            if (line.confidence >= 0.40) puts(line.string.UTF8String);
        }
    }
    return 0;
}
