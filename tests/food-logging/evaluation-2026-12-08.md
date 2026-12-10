# Meal and drink logging evaluation

December 8, 2026 · Companion web app · Phone-size Chrome viewport

**14 of 14 synthetic cases passed on the release build.** A further 3 of 3 passed through the public sign-in and deployed app. Each saved result was read back from the server after reload. Test inputs included four generated photos and one synthesized microphone recording.

Before this change, the app asked about identity in 0 of 4 ambiguous drink cases and saved the reported identity and amount together in 1 of 4. In this run it asked in 4 of 4 and 4 of 4 passed their saved identity, volume and reference checks.

| Case | First response | Saved result | Energy estimate |
| --- | --- | --- | --- |
| tap-water | What was in the glass? | 250 mL Tap water | 0 kcal |
| regular-soda | What was in the glass? | 250 mL Lemon-lime soda, regular | 107 kcal |
| orange-juice | What was in the glass? | 180 mL 100% orange juice | 91 kcal |
| orange-squash | What was in the glass? | 180 mL Orange squash diluted with water, unknown ratio | Unknown |
| unknown | What was in the glass? | Orange-colored drink, unidentified | Unknown |
| banana | Ready for your review. | 1 medium Banana | 105 kcal |
| mixed-meal | What is the yellow dish in the bowl? | 0.5 cup Cooked white rice, 1 cup Homemade yellow moong dal | Partial coverage (1/2) |
| repeat-dal | I found your White rice and homemade moong dal meal from Nov 26. Were the ingredients and portions the same this time, or did anything change? | 200 g Cooked white rice, 1 cup Homemade yellow moong dal | Partial coverage (1/2) |
| photo-only | I see white rice on a plate with a bowl of yellow dal. Would you like to log it? | 100 g Cooked white rice, 80 g Yellow lentil dal | Partial coverage (1/2) |
| edit-juice | Ready for your review. | 120 mL Orange juice, 100% | 62 kcal |
| spoken-water | What was in the glass? | 250 mL Tap water | 0 kcal |
| edit-saved | Ready for your review. | 300 mL Tap water | 0 kcal |
| decline-reference | Ready for your review. | 100 g Banana | Unknown |
| custom-recipe | Ready for your review. | 100 g Raw apple with skin, 50 g Raw banana | 96 kcal |

## What the tests established

- Five further runs checked the visible draft between answers. The paired 250 mL drinks saved as tap water with 0 g sugar and regular lemon-lime soda with about 27 g sugar.
- The two clear-drink cases reused one image. The two orange-drink cases reused another. Each pair required the tester’s answer to distinguish the drinks. The unknown-dilution case kept the amount consumed and left the nutrient estimate open.
- A mixed lunch was logged 12 days in the past, retrieved from the same test journal and logged again with a changed rice portion. The custom-recipe case checked that a one-portion recipe survived reload. Other cases exercised a spoken answer, an explicitly declined reference and editing a saved entry without creating a duplicate.
- Energy values above are estimates from the selected Food DB records. A partial count shows how many components contributed energy; the app does not present their subtotal as a whole-meal estimate.

An earlier build identified a medium banana but selected a reference with no medium-size weight. The released matching flow checks the available size measures, and the banana case now requires a portion-based energy estimate.

The first public smoke test exposed a Food DB search failure on supplemental records missing a published inflammation score. The reference service now returns those records with the published field empty. The public cases above were rerun after that fix.

## Accuracy still to measure

These cases evaluate conversation, reference selection, portion handling and persistence. A weighed-meal study would be needed to measure nutrient error. Use a held-out set of real meals and drinks with weighed recipe ingredients, cooked yield and amount consumed. Compare photo alone and photo plus follow-ups on the same meals. Report absolute error by nutrient, reference acceptance and correction rates, missing coverage, and questions per saved log. Review results separately for home cooking, restaurant dishes and packaged drinks.

The Food Inflammation Index is the Food DB’s composition percentile. Tap water received a high percentile in this synthetic run despite contributing zero calories. The percentile needs separate validation before it can inform an interpretation about a person’s symptoms or inflammation. Detecting trace cross-contact was outside this evaluation.

[Reusable cases](cases.json) · [Observed conversations and saved references](results/2026-12-08.json)
