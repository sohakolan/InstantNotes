#include "zinc_native_notes.h"
#include <cstdint>
#include <cstring>
extern "C" {
void notes_request(int32_t, const uint8_t*, size_t, const uint8_t*, size_t);
const char* notes_events();
void notes_free(char*);
double notes_clipboard_revision();
bool notes_active();
void notes_panel(double);
}
struct HostNotes : NativeNotes {
  bool active() override { return notes_active(); }
  void panel(double width) override { notes_panel(width); }
  void request(int32_t id, zrt::String command, zrt::String args) override {
    notes_request(id, reinterpret_cast<const uint8_t*>(command.ptr()), command.bytes(), reinterpret_cast<const uint8_t*>(args.ptr()), args.bytes());
  }
  zrt::String events() override {
    const char* data = notes_events();
    auto result = zrt::String::from(data, static_cast<uint32_t>(strlen(data)));
    notes_free(const_cast<char*>(data));
    return result;
  }
  double clipboardRevision() override { return notes_clipboard_revision(); }
};
NativeNotes* zinc_create_Notes() { static HostNotes service; service.rc = zrt::IMMORTAL; return &service; }
