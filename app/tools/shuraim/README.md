# Where ash-Shuraim's words are

`public/data/shuraim/<surah>.json` holds one list per ayah: `[word, from, to, word, from, to, …]`, words counted from 1, times in ms, in the order he says them. He often goes back over a phrase, and then its words are there twice. Quran.com's own timings leave that out, and in a few ayahs (12:50, 12:75) they're seconds off, so a part cut with them could start or stop in the wrong place.

It was made on 1 January 2027 from the recordings the app plays (verses.quran.com/Shuraym), 17½ hours, with the voice model the app listens with (Tilawa). In this order:

1. `places.py` lets the model hear every recording: how likely each sound is, every 40 ms, and how loud it is, every 5 ms.
2. `said.py` and `back.c` find the words in that, allowing him to go back to an earlier word. Run it again after every step that changes what was heard.
3. `mend.py` hears an ayah again where the words fit badly, or where he's clearly speaking and the model wrote nothing down (`holes.py`).
4. `dur.py` finds words that take longer than their sounds and signs should, and `repeats.py` hears those on their own. The model tends to skip a phrase it has just heard, and then one word seems to last for four seconds. 48 ayahs had a repeat like that.
5. `breaths.py` hears what follows every breath inside an ayah on its own, because he only goes back after a breath. It's run for the clear breaths and then for the short, faint ones (`MS=200 DB=9 TAG=B`), 4,099 in all. `again.py` puts right what the table had wrong. That was 37 more ayahs, some of them off by a single word (2:261, 22:40).
6. `hand.py` places the three recordings that hold another ayah too (44:50, 81:17 and 81:25), and four ayahs where two words sound the same and the wrong one was picked (2:90, 5:33, 24:61 and 41:10).
7. `cuts.py` finds the exact place to cut. Between two joined words that's where the sound changes: the middle one of the steepest fall in loudness, the quietest moment and the biggest change of tone. The next word starts 20 ms before it and the last one ends 20 ms after it. Next to a pause it's where the sound dies away and comes back.
8. `choose.py` listens where a long sound joins two words and the cut could be in more than one place, and `apply.py` keeps the better one.
9. `verify.py` cuts random parts exactly as the app does and has the model write down what it hears. `hear.py` is what it, `breaths.py` and `choose.py` listen with.
10. `pack.py` writes the files the app uses.

The scripts import the voice model and the word forms from the folder the recitation checker is trained in (`cut.py`, `text.py`, `reading.py`, `feats.py`, not in this repository), so they're here to show how it was done. `node test/shuraim.mjs` checks the result: every word of the Quran has a place, in an order that makes sense, and can be cut.
