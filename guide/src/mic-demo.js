// Stands in for the app's microphone. The guide never asks for it.
export const open = () => ({ context: null, stream: Promise.resolve(null), async heard() {}, release() {} });
