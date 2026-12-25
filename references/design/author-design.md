# Design Wisdom from Acamaeda (TMT's Creator) — Principles, Not Quotas

> Source: Acamaeda's design notes (TMT Discord / community threads, 2020-10 to 2023-04).
> These are **principles for good feel**, to be weighed against your creative concept —
> they are NOT static gates, and none of them forbids trying a bold experimental structure.

### Where this skill used to disagree with its own statistics

| Topic | Acamaeda's note | Takeaway |
|---|---|---|
| Pay-to-unlock gates | *"Not good to have to buy an upgrade to unlock something that you also have to pay to use after"* (2022-06-26) | Prefer threshold unlocks for layers you pay to prestige. |
| Softcaps vs cost curves | *"Cost scaling is usually better than softcaps… easier to understand (10x points isn't actually 10x if it's softcapped)"* (2022-07-04) | Use cost scaling for routine progression; reserve softcaps for genuine runaway loops. |
| Boosting hidden upgrade numbers | *"Try to avoid having effects that boost an upgrade's effect. Only boost resources or named mechanics."* (2021-02-24) | Meta-bonuses should rewrite named mechanics or visible resources, not invisible multipliers on another card. |
| Exponents on tiny numbers | *"Exponents are very weak when the value that they are boosting is low. They make for bad early upgrades."* (2020-10-07) | Early bonuses should feel big in absolute terms; use `pow`/`log` curves for mid/late scales. |

## §1 Pacing and resets `[plan]`

1. **A major reset must speed the game up from the very first second.** The run right after
   a prestige should feel faster than the one before, immediately — not after five minutes
   of re-clicking. If new power only arrives once automation comes online, the reset felt
   like a punishment.
2. **Under 10 seconds to the first boost** (2021-05-20). Anything slower and the player has
   nothing to do. Enforced as a balance target in `assets/balance-defaults.json`
   (`firstUpgradeCost`).
3. **If a reset cycle runs longer than a minute, every single reset must pay something**
   (2020-10-07). *"Doing multiple identical runs in a row without even a small bonus is not
   fun."* Either more currency carried in, or a new purchase each time.
4. **Never hard reset the player** (2020-10-07). Not to prevent cheating, not to fix
   inflation. Use `fixOldSaves` for inflation; let people play the way they want.
5. **Balance so each new layer gets you to the point of the next one, then visibly slows
   there** (2020-10-07). The slowdown is what makes the next reset worth doing.

## §2 Costs and curves `[plan]` `[auto]`

6. **Prefer raising costs over capping gains** (2022-07-04) — unless your theme IS a cap
   (e.g. exam score 150, thermometer limit). Cost growth is legible: the player can predict
   it, and "10× points is actually 10×" stays true.
7. **Scales must still be useful at zero** (2020-10-07). An upgrade that scales with the
   currency you spend should give *something* before you have spent anything, otherwise
   its early value is a rounding error.
8. **An upgrade whose currency grows too fast stops being an upgrade** (2022-07-13). It
   degenerates into a compact milestone you click once. Upgrades are most interesting when
   saving up for them is a real decision.
9. **Exponents are weak on small numbers** (2020-10-07). `points.pow(0.5)` on 12 points is
   3.46 — a rounding error next to your next cost. Use `pow` on mid/late currencies, and
   flat/absolute bonuses early. Tetration is worse still at low values.
10. **A cheap "key" upgrade in a steep ladder is good pacing, not a bug** — an occasional
    sudden drop breaks the rhythm and rewards a particular build order.

## §3 Upgrades: how many, and what they are for `[plan]`

11. **Don't start the game with upgrades** (2022-06-01). They are overdone and build no base
    mechanic to hang prestige on. Find a verb first — Antimatter Dimensions starts with
    *dimensions*. If the theme has a natural unit, spend the first layer on it.
12. **Keep the count down** (2022-07-03). Upgrades work as an enhancement of another
    feature or as a strategic choice — not as a wall of 200 rows.
13. **Reveal upgrades alongside new features, never one at a time** (2022-07-03). Revealing
    them serially hides information and destroys the choice.
14. **One production bonus per upgrade** (2021-02-24). Multiple bonuses only if they touch
    genuinely distinct resources (points *and* prestige points). Never three effects in one.
15. **Never boost another upgrade's effect** (2021-02-24). Boost resources or named mechanics
    instead — an upgrade whose number another upgrade raises is unreadable and fragile.
16. **Unlocking something you must then pay for is bad value** (2022-06-26). Use a threshold
    (milestone, `requires`, or a `display-text` showing when it arrives). See §0 #1.
17. **Effects should report their value before you buy them**, and check ownership when
    applying (2020-10-07) — so the player can see what they are getting.
18. **Every boost must actually help reach the next goal**, including indirectly boosting
    the currency it was paid in (2022-10-30). This is the same idea as `N-UNWIRED`.
19. **More upgrades → keep/automate them sooner.** (2021-05-20) The more there are, the
    earlier they must survive resets or be auto-bought.

## §4 Buyables `[plan]`

20. **Each buyable needs a distinct purpose** (2022-07-03), and every purchase must give a
    noticeable benefit. Antimatter Dimensions' IP and Dilation buyables are the model.
21. **Don't buy the same buyable constantly** (2022-07-03). Keep them across resets and
    automate them *before* buying becomes the bulk of your reset time.
22. **Buyables that give free other buyables muddy the impact** (2022-07-03) — the player
    can no longer tell what their purchase did.
23. **A lot of buyables makes each one meaningless** (2022-07-03).
24. **Static currencies need buy max early** (2020-10-07). Otherwise "buy another one" is
    a thousand identical clicks. Consider bulk buy if autobuyers can't keep up.
25. **Never make the player choose between production and QOL from one static pool**
    (2021-02-24) — they will simply not be able to afford the QOL for a long time. Use
    separate sources, orderable independent upgrades, or a tech tree where QOL sits on the
    path to production.

## §5 Layer and reset structure `[plan]`

26. **Automate static layers with `resetsNothing` + `autoPrestige`; normal layers with
    `passiveGeneration`** (2020-10-07). They are different problems.
27. **Consider resetting generator power on same-row resets** (2021-05-20) so boosting that
    layer's production stays worth doing.
28. **A layer you can only enter by buying an upgrade is a bad gate** (2022-06-26).
29. **Lots of milestones? Use achievements** (2021-09-09) — they are far more compact, and
    reaching back through a 30-step milestone chain is tedious.
30. **Milestones should gate on `total`/`best`, not current** (2020-10-07) — otherwise a reset
    un-earns the milestone unless you keep points across resets.
31. **When a reset wipes a lot at once, the first-time bonus must improve every part of
    getting back** (2020-10-07) — especially the slowest and most click-intensive parts.
32. **Don't put milestone toggles inside a separate subtab** (2022-09-27); put them where
    they are reachable. Also avoid several tabs of buyables you must babysit at once.

## §6 Naming, display, readability `[auto]`

33. **Never show internal names to the player** (2021-02-24) — not buyable ids, not the
    prestige exponent, not upgrade ids, not `points` if you renamed it. The player has no
    idea what "2" or "0.5 exponent" means.
34. **Layer colors must keep text readable** (2023-04-17). A dark layer color makes the
    upgrade, challenge and prestige button text unreadable unless you also restyle those
    backgrounds. The engine puts your layer color behind those buttons
    (`template/js/components.js` — upgrades, challenges, prestige button, automation
    toggles). Check `N-CONTRAST`.
35. **Display the currency in the tab that spends it** (2022-07-05), so the player can see
    how close they are.
36. **Add hotkeys, and put the key in the description** (2020-10-07) — e.g.
    `"p: reset for prestige points"`. Check `N-HOTKEYDESC`.
37. **Custom CSS and per-row/column tabFormat styling are how a game gets an identity**
    (2022-06-01) — a stock-looking tree is forgettable.

## §7 Player agency `[plan]`

38. **Create real choices** (2022-06-01) — upgrades at similar prices giving *different*
    kinds of benefit, so order matters. Antimatter Dimensions' Infinity Points is the
    reference. If numbers inflate past that, it is time for a new currency.
39. **Turn automation on when it unlocks** (2022-09-27). Most players would rather have it
    running than toggle it.
40. **Don't take the game away from the player** (2020-10-07) — no forced resets, ever.

## §8 Engine gotchas `[auto]`

41. **Never use `() =>` for layer/component functions** (2020-10-07). Arrow functions have
    no own `this`, so `this.layer` / `this.id` are undefined and the engine's context is
    lost. Use `function() {}` — the engine calls these with the component as `this`.
    Check `N-ARROWTHIS`.
42. **Store long strings, tab layouts and CSS objects in variables** (2020-10-07) to keep
    the code readable and reusable.
43. **Hotkeys need the key in the description** (see #36).
44. **Do not use ExpantaNum (TMT+ / "Better Modding Tree")** (2021-05-20). It performs
    badly, is not officially supported, and buys you nothing until you exceed
    Break_Eternity's limit (1.8e308 e's). Already enforced by `C-EXPANTA`; use
    `Decimal` and `Decimal.pow`.

---

## §9 Engine safety items in this chapter (not design taste)

- #41 Never `() =>` when using `this` (`N-ARROWTHIS` checks this)
- #34 Layer color readable on background (`N-CONTRAST` warns if color is too dark for text)
- #36 Hotkey description names its key
- Decimal discipline, no `.mod()`, Vue 2 only, `passiveGeneration()` returns a plain number (`references/core/01`, `07`)
