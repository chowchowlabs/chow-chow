# Offline recipe normalization

Counts include every original position. A whole recipe must pass on every line. The first seven rows measure candidate coverage. The next rows narrow to one candidate, add weight sources, then require all six nutrients. All matches and amounts are experimental.

## Distinct ingredient labels

The input assigns labels to 22,207,446 positions. There are 4,822,022 distinct input labels, 4,634,286 nonempty normalized forms and 4,533,525 nonempty simplified forms. Matching uses both forms and preserves the originals.

## All sources

22,217,505 lines in 2,338,486 recipes

| Pass | Lines | % | Whole recipes | % |
|---|---:|---:|---:|---:|
| Source-coded or approved | 55 | 0.00 | 11 | 0.000 |
| + Literal reference name | 588,946 | 2.65 | 276 | 0.012 |
| + Normalized names and source aliases | 707,912 | 3.19 | 677 | 0.029 |
| + Multilingual seed vocabulary | 4,654,357 | 20.95 | 21,728 | 0.929 |
| + Cleaned qualifiers and unit remnants | 5,354,420 | 24.10 | 23,386 | 1.000 |
| + Reference families (search only) | 5,706,012 | 25.68 | 27,584 | 1.180 |
| + Multilingual concept links (search only) | 6,543,439 | 29.45 | 29,749 | 1.272 |
| One direct candidate or approved | 4,320,841 | 19.45 | 3,435 | 0.147 |
| Explicit mass and wording check | 304,724 | 1.37 | 138 | 0.006 |
| + Unambiguous reference portions | 1,501,302 | 6.76 | 272 | 0.012 |
| + Screened recipe weight estimates | 1,826,969 | 8.22 | 539 | 0.023 |
| All six nutrients and usable mass | 1,783,005 | 8.03 | 502 | 0.021 |

## Web recipes only

21,800,773 lines in 2,280,092 recipes

| Pass | Lines | % | Whole recipes | % |
|---|---:|---:|---:|---:|
| Source-coded or approved | 0 | 0.00 | 0 | 0.000 |
| + Literal reference name | 577,420 | 2.65 | 265 | 0.012 |
| + Normalized names and source aliases | 693,611 | 3.18 | 664 | 0.029 |
| + Multilingual seed vocabulary | 4,525,426 | 20.76 | 21,209 | 0.930 |
| + Cleaned qualifiers and unit remnants | 5,219,643 | 23.94 | 22,794 | 1.000 |
| + Reference families (search only) | 5,551,616 | 25.47 | 26,250 | 1.151 |
| + Multilingual concept links (search only) | 6,387,260 | 29.30 | 28,396 | 1.245 |
| One direct candidate or approved | 4,216,082 | 19.34 | 3,215 | 0.141 |
| Explicit mass and wording check | 299,895 | 1.38 | 122 | 0.005 |
| + Unambiguous reference portions | 1,489,685 | 6.83 | 256 | 0.011 |
| + Screened recipe weight estimates | 1,812,887 | 8.32 | 516 | 0.023 |
| All six nutrients and usable mass | 1,768,980 | 8.11 | 490 | 0.021 |

## Batch screening

Of the complete six-nutrient recipes, 5 have repeated ingredient text or an ingredient above 10 kg. That leaves 497 experimental batch totals across all sources.

## Remaining gaps

| Reason | Lines |
|---|---:|
| unmatched | 15,674,066 |
| amount or wording | 2,493,872 |
| search only | 1,189,019 |
| ambiguous | 1,033,579 |
| missing nutrient | 43,964 |

## Recipe length

| Ingredient positions | Recipes | All six nutrients and mass on every line |
|---|---:|---:|
| 1 | 83,812 | 142 |
| 2 | 38,556 | 170 |
| 3 | 71,379 | 90 |
| 4 | 111,887 | 64 |
| 5+ | 2,032,852 | 36 |

Counts measure coverage, not correctness. A batch can still contain duplicated source lines, a wrong food match or an unreliable serving assumption. No recipe is certified by this run.
