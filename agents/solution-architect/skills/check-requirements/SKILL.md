---
name: check-requirements
description: Use it for every requirement and number in the design, to see if the design can really meet it.
---

1. List every number the design promises: speed, load, hours to recover, data it can lose, growth and dates.
2. For each one, find the part that has to deliver it, and do the sum. Add up the steps for a time. Divide the peak load by what one part can handle. Compare the time to rebuild a part with the time allowed.
3. If the sum doesn't fit, that's a finding. Put the sum in it. If the design doesn't give the numbers for a sum, that's not said.
4. Judge a speed or load target in normal running, at the load the design gives. Don't add up the worst case of everything at once. A retry, a queue after a fault or a part that's down is judged against the recovery target, and only that.
5. Look for any single part that would stop the whole service. It's broken only when the design says how long replacing it takes, and that's longer than the target.
6. Check that a restore is tested each year. A yearly test is enough. It doesn't have to repeat the targets.
7. Check that the design gives a cost to build, a cost to run and who pays. An estimate is enough, and it doesn't have to show its working. It's broken when the design says a cost isn't known.

Do each sum twice. If the design gives its own total, check it. If a number meets its target, even narrowly, it's met. A rule about time or load is broken only when the usual path, worked out from the design's own numbers, misses a number the design promises. These aren't misses: a retry after a failure, a pause between repeat messages about the same thing, and a recovery time that overlaps a deadline.
