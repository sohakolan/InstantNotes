#import <AppKit/AppKit.h>
#include <algorithm>
static NSWindow* notesWindow() {
    if (NSApp.mainWindow) return NSApp.mainWindow;
    for (NSWindow* window in NSApp.windows) if (![window isKindOfClass:NSPanel.class]) return window;
    return nil;
}
extern "C" bool notes_active() { NSWindow* window = notesWindow(); return NSApp.isActive && window.isVisible && window.isKeyWindow; }
extern "C" void notes_panel(double percent) {
    NSWindow* window = notesWindow(); if (!window) return;
    NSScreen* screen = window.screen ?: NSScreen.mainScreen; if (!screen) return;
    NSRect frame = screen.visibleFrame;
    frame.size.width = std::min(frame.size.width, std::max(360.0, screen.frame.size.width * std::clamp(percent, 10.0, 60.0) / 100.0));
    frame.origin.x = NSMaxX(screen.visibleFrame) - frame.size.width;
    window.level = NSFloatingWindowLevel;
    window.hidesOnDeactivate = NO;
    window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
    [window setFrame:frame display:YES];
}
