# Ammunition when the whole defence surrenders under §15.15

## Rule comparison

In the supplied rules at 3a7317f, R/battle.R:888–896 returns on an all-dry surrender before the attacker's charge at 955–963. Anti-armour fire has its own charge at 606. A six-point infantry assault from C2003 to C2004 with fixed rolls of 33 consumed zero detailed ammunition against a dry defence and six against a defence holding two or 100. The corresponding abstract charge was zero on surrender and one otherwise, or two otherwise under F106 A.

The cited printed reading in rules PR #105 requires an actual assault with offensive strength to force surrender (§§15.15, 15.21 and 15.29). It does not specify how to settle a sealed payment. F106 chooses the abstract cost per battalion between §32.21 and chart 50.2. It does not choose the payment timing.

**Abstract supply retains its historical charge.** The native test attackers_pay_double_and_a_hex_out_of_ammunition_surrenders_r_120 in crates/cna-game/src/ammo.rs requires a two-point debit even when the hex surrenders without dice. Mission 5 in golden.rs includes this case at Halfaya Pass. The trial with the R timing changed the campaign end and browser fixtures. The abstract engine still differs from R on dry surrender, as measured in tests/rules-combat.mjs. No historical fixture or hash was refreshed for this change.

## Combined game

Detailed logistics follows the R net charge while reserving ammunition at assignment. The full order must be affordable. The sealed debit is independent of the defender's stock. The existing reveal reports the commitment. A separate event reports unused rounds only after confirmed surrender of the entire dry fighting defence without a rolled assault. A fighting defence, declined attack or merely missing roll earns no return.

For each shooter the return is the difference between the rounded-up bill before and after dropping that target. Both bills include anti-armour and every remaining destination. The engine reverses the original lots in reverse draw order. Shared dumps and trucks use the group's opening ceiling. A missing, relocated or overfull carrier gets no credit, and a lost lot cannot be reassigned. A missing or mismatched shooter cannot claim a payment. Leaving combat discards outstanding receipts. Old paid orders without receipts remain paid. New assignments in old games create receipts normally.

The optional save field sandfront.logistics[side].assaultBills maps shooter IDs to hex, rate, anti, targets, paid and draws. Each paid entry pairs a source (unit, dump or a truck ID tagged as truck) with the outstanding debit. Each draws entry records the group opening, shooter opening and balance after the outstanding debit. Import checks source arithmetic, unique lots and correspondence to the logged order. These are consistency checks on editable saves. They cannot authenticate a wholesale rewrite of the order history and stock records.

## Archived continuation

The combined probe used build 707a23a, WASM SHA256 847bd5425b10b1772cef4f8b15617d03f16ce48fdeab7a4b93c16153ec2de281. The separate abstract experiment was subsequently reverted in 3ab22b7. The probe loaded the archived The Last Chance opening in audit/2026-12-26-play/openings and applied the 48 orders from open-choices-frozen.json. Every original event and view matched. Only save 48 had an additional field. The Axis receipts covered 66 shooters and 349 rounds.

| UTF-8 bytes hashed with SHA256 | Digest |
| --- | --- |
| JSON.stringify of axis.assaultBills, 8,638 bytes | f69c9bc23593b3be941adaa4967f93a47b5bea1b431bc41f19663410e96edc7a |
| Same object prefixed with ,"assaultBills": | 3ee2489a4edf955787d17ce95b6673d961c9223a728622d40ef41acbae283aeb |
| Save with receipts | e43fa4c9afbfbc1aa82ced574fdd1590335ef3faa5c8dbb6cb310c196ead7a47 |
| Save excluding exactly that field, matching the archive | bf2ffcb03846297e1cad4066220b23d892781559a2eac50f69beb1b6e361a5ca |
| Unchanged acting view | b6b5f2bdd6a1f682aba32f952449b3532a8d8d4ca3309ee0dec98fd4addd5f63 |

The continuation used the first offered legal order each time. Receipts appeared at 48 and cleared at 69 in half A, then appeared at 106 and cleared at 119 in half B. Across six such windows, every opening and closing save and view survived reload byte for byte. Game over at order 355 left neither army with receipts. The continuation beyond order 48 is a runtime check, outside the archived prefix.

Run the focused cases with `node --test tests/combined-surrender.mjs`.
