// Stands in for the app's recite.js in the guide itself, so a question there can be answered by a made-up recitation. Nothing is listened to.
import { recite } from "./listen-demo.js";
export const ready = true;
export const warm = async () => ({ recite: (o) => recite({ ...o, clean: true }) });
