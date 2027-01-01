// Stands in for the app's readers.js in the guide and its practice copy. Anyone with the link can open them, so the names are made up.
export const READERS = [{ id: "adam", name: "Adam" }, { id: "noor", name: "Noor" }];
export const nameOf = (id) => READERS.find((r) => r.id === id)?.name;
