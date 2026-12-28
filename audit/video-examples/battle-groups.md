# Forming Italian and German battle groups

At [2:58:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10723s) the walkthrough describes ad hoc Axis formations. It names no specific membership or march for this explanation. The two legal examples in `tests/video-battle-groups.mjs` use unchanged scenario deployments and normal organisation orders.

## Italian headquarters

Graziani’s Offensive, seed 5, begins with the 129th, 133rd and 146th infantry battalions and I(M) at C4218. Detaching the four allows the commander to attempt Gruppo Allegri. Three infantry fail the chart limit. Two infantry and the tank succeed. Each member spends one command point to detach and two to join. The headquarters spends six. A further group in this hex would have raised the clear-terrain stack to seven against a ceiling of six.

At C0716, Gruppo Bignami takes one Saharan battalion. A third Italian group cannot form at B5504 until Bignami's last member leaves. In the independent movement branch Bignami and its battalion move together. The engine still refuses a voluntary move by the attached battalion alone.

The pre-fix engine interpreted the blank allowance on both Italian group headquarters as zero. It charged Allegri six disruption points during formation and Bignami two, then refused to move either under §6.1. The [Italian organisation file](../../vendor/cna/data/oa/it.json) lists these groups without their own counters. Its Allegri note and §6.15 assign the component pace. The fix derives the allowance at use time. The Axis sees 10 in both examples. The save keeps the printed field blank.

## Independent check

The [R control](italian-groups.R) uses [sandfront-rules at c62ff7e](https://github.com/sondreskarsten/sandfront-rules/tree/c62ff7e). The reference implementation derives a minimum in `R/derived.R` and gives an empty headquarters 30 until it has a rated member. In the check a two-battalion Italian group has an allowance of 10, spends four points to form and two to move, and suffers no disruption. A single-member second group stays behind. A third is refused under §19.73.

Run both checks from the repository root.

```sh
Rscript --vanilla audit/video-examples/italian-groups.R path/to/sandfront-rules
node --test tests/video-battle-groups.mjs
```

## German control

Operation Crusader, seed 5, starts I/8 Panzer, II/8 Panzer and both 115th infantry battalions at C4613. Kampfgruppe Bach rejects the two panzer battalions together. It accepts I/8 with both infantry battalions and spends six command points without disruption. A second formation attempt with the same headquarters fails. The group remains through the first two detachments and dissolves after the last German member leaves.

## Anti-tank guns

Run `node --test tests/video-antitank-guns.mjs` to check the two augmentation cases named in the same passage. They use Combined play with controlled dates, paid production entries and trained stock at the receiving hex. No gun delivery or training duration is inferred from these cases.

* **German headquarters** — The fixture uses the Operation Crusader roster at C4408 on the campaign calendar. Crusader itself ends on GT65. The Axis track on map D bars the 155th regiment from forming the battery at GT74 even when the other units meet the strength requirement. At GT75 the strength test applies. With the 33rd anti-tank battalion at five of eight points, §19.82 blocks a new battery. At six of eight, the infantry headquarters can start with three to six points. The division headquarters cannot take the battery. Adding six 5 cm points spends three command points, leaves two in stock, reduces the headquarters pace to 15 and closes the order.
* **Commonwealth infantry** — Holding the campaign opening roster fixed at D3615, the test changes the date from turn 74 to 75. Both units first qualify on turn 75. The historically motorised 1 CIH takes two 2-pounder points. The 1/6 Rajputana Rifles takes one. Both retain their original movement ratings and pay one command point apiece.
