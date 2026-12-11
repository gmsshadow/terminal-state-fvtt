# Terminal State for Foundry VTT

An unofficial game system for **Terminal State (TRMNL.ST8)**, a cyberpunk Year Zero Engine game, for Foundry VTT
V14 (ApplicationV2 throughout). It is a sibling of [yze-core-vtt](https://github.com/gmsshadow/yze-core-vtt): the
rules are hard-coded rather than built in a hack builder. You need the Terminal State book to play; no rules text is
included.

## What's in it

- **Character sheet** laid out after the TRMNL.ST8 sheet: Body, Flex, Tech and Cool with Max and their Conditions
  (Wounded, Fatigued, Confused, Unnerved), the twelve attribute skills plus Drive, Health / Resolve / Firewall with
  damage, stress and breach, Rep (rating, renown, DMZ Rep), Cred and credit checks, Style, AP, augments with the
  Augmentation Limit, weapons and armor, gear with Carrying Capacity, apps, contacts and the Contact Pool, talents,
  drone and vehicle blocks, background, Pride / Problem / Purpose, relationships, appearance, hazards and addiction.
- **Rolls**: two base dice (attribute + skill, D6-D12). 6+ is a success, 10+ is two. Positive steps raise the higher
  die first (extra steps past 2D12 become Style); negative steps lower the lower die first and remove D6s; with no
  dice left you roll a desperate 2D6. Weapon/gear accuracy dice (two for Rare), the datalink die, Style spent for
  automatic successes (blocks the push and gives the Referee Edge), and help.
- **Pushing** re-rolls the base dice that aren't successes (never accuracy or datalink dice). A failed push gives the
  attribute's Condition, +1 Style and a reliability roll for gear used; any 1 means a fumble or jam. Extra successes
  after a push can be turned into Style. A mishap on the first roll can't be pushed and offers the Condition or
  lowering gear reliability. NPCs push for 2 Edge.
- **Pride**: once per session, after a failure, re-roll with an extra D12. Fail again and it's lost.
- **Damage**: weapon damage + extra successes, crit threshold, automatic armor roll (two dice of the rating, each
  success blocks one, 1s degrade it when damage gets through), Broken at zero, critical injury and hit location.
  Stress and breach on Resolve and Firewall.
- **Checks**: credit checks (session allowance = Rep / 2, max 6), extending credit, ammo and reliability rolls.
- **Edge tracker** for the Referee, with New session (Style, Pride and credit checks reset, Edge cleared) and New
  scenario (Cred back to the Rep rating).
- **Initiative**: D10, ties to the higher Flex.
- **NPCs** (only the skills they have are shown) and **drones/vehicles** (Maneuverability, Hull, AR, SSP and the rest).

## Character creator

**Create Character** at the bottom of the Actors sidebar (or the user-plus button in a character sheet's header)
opens a guided creator that follows the rulebook's 13 steps: humanity type, the social status roll, origin, crew
theme, name / age / appearance, concept and profession, concept ability, Pride / Problem / Purpose, relationships,
attributes (only the key attribute can reach D12, one trade to D6), Rep / Cred / Style and lifestyle, skills
(required skill at D10, two steps, Citizen / Ringer / Fabricant / crew adjustments), augments, starting gear and apps,
and contacts against the Contact Pool. It checks each step and builds the character with its talents, augments, gear,
apps and contacts.

The rules maths is in the system. The book's tables (origins, names, professions, starting gear...) come from a
content module: any active module whose `module.json` has `"flags": { "terminal-state": { "chargen": "<file>.json" } }`.
The Terminal State: Core Compendium ships one and its items are pulled from its packs. Without it the creator still
works with free text.

## Critical injury tables

The book's tables are not included. Create world RollTables named `Crit: Leg`, `Crit: Arm`, `Crit: Torso`,
`Crit: Head` and `Crit: Mental` and the system will draw from them (the prefix is a world setting).

## Development

```
npm install
npm test
node tools/check-syntax.mjs
```

Tests run in Node against a stubbed Foundry API. The system has also been run in Foundry 14.371.
