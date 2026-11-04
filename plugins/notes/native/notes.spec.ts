import { NativeModule, requireNative } from 'zinc:native';
export interface Spec extends NativeModule {
  active(): boolean;
  panel(width: f64): void;
  request(id: i32, command: string, args: string): void;
  events(): string;
  clipboardRevision(): f64;
}
export default requireNative<Spec>('Notes');
