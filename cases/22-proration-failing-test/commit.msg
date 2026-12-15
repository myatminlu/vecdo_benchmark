Fix proration test after the applyRatio refactor

Proration now goes through applyRatio and rounds half away from zero like
the other money ratios, so 1000 * 8/30 is 267, not 266. Update the test and
the doc comment, and add tests for applyRatio itself.
