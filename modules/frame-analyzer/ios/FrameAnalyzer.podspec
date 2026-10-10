Pod::Spec.new do |s|
  s.name           = 'FrameAnalyzer'
  s.version        = '0.1.0'
  s.summary        = 'On-device frame extraction and face analysis for gallery videos'
  s.description    = 'Extracts frames from videos, scores faces with Apple Vision and saves frames to Photos.'
  s.author         = 'Murat Baris Tekin'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Photos', 'Vision', 'CoreImage', 'ImageIO', 'CoreLocation', 'UniformTypeIdentifiers'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
