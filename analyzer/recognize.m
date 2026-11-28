#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#include <string.h>

// A JPEG arrives on stdin; recognized label lines leave on stdout.
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSData *data = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        BOOL logo = argc == 2 && strcmp(argv[1], "--logo") == 0;
        request.usesLanguageCorrection = logo;
        NSError *error = nil;
        NSArray<NSString *> *supported = [request supportedRecognitionLanguagesAndReturnError:&error];
        BOOL thaiFirst = argc == 2 && strcmp(argv[1], "--thai-first") == 0;
        BOOL supportsThai = [supported containsObject:@"th-TH"];
        if (thaiFirst && !supportsThai) return 0;
        request.recognitionLanguages = !supportsThai || logo ? @[@"en-US"] :
            (thaiFirst ? @[@"th-TH", @"en-US"] : @[@"en-US", @"th-TH"]);
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:data options:@{}];
        if (![handler performRequests:@[request] error:&error]) {
            fputs("Vision could not read the captured frame.\n", stderr);
            return 1;
        }
        for (VNRecognizedTextObservation *item in request.results) {
            VNRecognizedText *line = [[item topCandidates:1] firstObject];
            if (line.confidence < 0.40) continue;
            if (!logo) {
                puts(line.string.UTF8String);
                continue;
            }
            NSString *word = [line.string lowercaseString];
            if ([word isEqualToString:@"planty"] || [word isEqualToString:@"life"]) {
                CGRect box = item.boundingBox;
                printf("%s %.6f %.6f %.6f %.6f\n", word.UTF8String,
                       box.origin.x, box.origin.y, box.size.width, box.size.height);
            }
        }
    }
    return 0;
}
