// The people who use this app. Each has their own marks, settings, quizzes and backup, on the phone and on the server.
export const READERS = [{ id: "muhammad", name: "Muhammad" }, { id: "samina", name: "Samina" }];
export const nameOf = (id) => READERS.find((r) => r.id === id)?.name;
