# Last-Line Deduper — SWAR scan, direct short-line tables

![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)
![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/hioraeriska/deduper36db-fresh2/rank.svg)
![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/hioraeriska/deduper36db-fresh2/reward.svg)

Entry for the make.fun bounty [Last-Line Deduper: fastest Node 22 dedup](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133).
`main.ts` reads the single file in `/input`, keeps each distinct line at its
last occurrence in order of those last occurrences, byte-exactly, and writes
the result to `/output`.

Method: SWAR scan for line starts, backward walk, direct seen tables for
1-3 byte lines, an exact open-addressing table for 4-8 byte lines, and a
latin1 string Set for longer lines.
