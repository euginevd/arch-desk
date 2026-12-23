---
name: check-requirements
description: Use it for every requirement and number in the design, to see if the design can really meet it.
---

1. List every number the design promises: speed, load, hours to recover, data it can lose, growth and dates.
2. For each one, find the part that has to deliver it, and do the sum. Add up the steps for a time. Divide the peak load by what one part can handle. Compare the time to rebuild a part with the time allowed.
3. If the sum doesn't fit, that's a finding. Put the sum in it.
4. Look for any single part that would stop the whole service, and how long it takes to replace.
5. Check that recovery is tested, not only planned: who does it, and when.
6. Check that what it costs to build and to run is there, at the use expected, with who pays.

Do each sum twice. If the design gives its own total, check it. If a number meets its target, even narrowly, it's met.
