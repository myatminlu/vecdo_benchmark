money: add applyRatio and use it for basis points and proration

We had three slightly different ways of computing money ratios. Route them
through one helper so they all round the same way (half away from zero,
like applyBasisPoints already did).
