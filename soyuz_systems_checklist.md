# Soyuz Systems Checklist — KDS Pre-Docking Configuration

This checklist lists the MFD settings that have to be in place before the Soyuz responds to
translation (W/A/S/D/E/Q) and attitude (O/L/K/Ö/I/P) commands.

If something is missing, the periscope shows a warning such as
**`PROP LOCKED — CHECK PGS / KDU / DPO`** when you try to thrust. The warning names the
subsystem that is not configured yet.

> You can also open this checklist inside the simulator with the **CHECKLIST** button at the
> bottom left of the periscope. In the simulator, a blue pen tick appears next to each item
> once the MFD is set up correctly.

---

## 0. Getting to the Soyuz Systems pages

| Step | Action | Result |
|------|--------|--------|
| 0.1 | Press **SEL** (bottom bezel) | `MODE SELECT` page |
| 0.2 | Press **R5 `<`** next to *Soyuz Systems* | `Soyuz-1-CM` systems page |
| 0.3 | Press **L2 `KDU`** next to *KDS (Propulsion)* | `PGS` page (first KDS page) |
| 0.4 | Use **R6 `>>`** / **L6 `<<`** to step PGS → KDU → DPO → SKD | |
| 0.5 | **R1 `<-`** goes back one level | |

A green **X** in a box means *open / armed / on*. An empty box means *closed / safe / off*.

---

## 1. PGS — Helium Pressurization

| # | Item | Softkey | Required indication |
|---|------|---------|---------------------|
| 1.1 | EPKN1 (helium valve, side A) | **L2 `M1+`** | X in EPKN1 box |
| 1.2 | PK1 (pyro valve, side A) | **L3 `ARM`** (left) | X in PK1 box |
| 1.3 | EPKN2 (helium valve, side B) | **L5 `M2+`** | X in EPKN2 box |
| 1.4 | PK2 (pyro valve, side B) | **R3 `ARM`** (right) | X in PK2 box |

**Note:** Both `ARM` keys *toggle* the valve. Pressing one again disarms its PK valve.
A side is only pressurized when **both** its EPKN **and** its PK show an X.

---

## 2. KDU — Propellant Valves

| # | Item | Softkey | Required indication |
|---|------|---------|---------------------|
| 2.1 | EKG1 / EKO1 (manifold 1 fuel + oxidizer) | **L2 `M1+`** | X in EKG1 and EKO1 |
| 2.2 | EKG2 / EKO2 (manifold 2 fuel + oxidizer) | **L5 `M2+`** | X in EKG2 and EKO2 |
| 2.3 | EKG3 / EKO3 (cross-feed) | **R4 `X-`** | Boxes empty (closed, nominal) |

**Note:** Cross-feed (**R3 `X+`**) is only needed if one PGS side has failed. It lets the
healthy side feed the other manifold.

---

## 3. DPO — Thruster Groups

| # | Item | Softkey | Required indication |
|---|------|---------|---------------------|
| 3.1 | DPO-M1 (thrusters 1, 3, 5, 7, 9, 11) | **L2 `M1+`** | Whole M1 row shows X |
| 3.2 | DPO-M2 (thrusters 2, 4, 6, 8, 10, 12) | **L3 `M2+`** | Whole M2 row shows X |
| 3.3 | DPO-B (thrusters 13 – 26) | **L5 `B+`** | Both B rows show X |

> **Important:** **DPO-B is the only thruster group that can translate.** Without `B+` the
> Soyuz can only rotate, and W/A/S/D/E/Q stay locked.

---

## 4. SKD — Main Engine (must be safe for docking)

| # | Item | Softkey | Required indication |
|---|------|---------|---------------------|
| 4.1 | SKD main engine | **R4 `Off`** | Text reads `SKD off` (K5 / K6 empty) |
| 4.2 | K1 / K2 (MA) and K3 / K4 (MB) | **L3 `MA-`** / **L5 `MB-`** | Boxes empty |
| 4.3 | Backup mode | **R5 `BCK`** | `(backup mode off)` |

> **Warning:** With `SKD on`, the periscope shows **`CAUTION: SKD ACTIVE — DISABLE FOR DOCKING`**.

---

## 5. Optional Soyuz systems

| # | Item | Path | Setting |
|---|------|------|---------|
| 5.1 | Solar arrays | Soyuz Systems → **L3 `SEP`** | `DPo` / `DSt` → 100 % (deployed) |
| 5.2 | SMIS docking floodlight | Soyuz Systems → **L4 `OVP`** | **L2 `C17`** → X for night docking |

These do not affect whether the thrusters work.

---

## 6. Final verification

| # | Check | Expected |
|---|-------|----------|
| 6.1 | Press a rotation key (O/L/K/Ö/I/P) | Soyuz rotates, no `PROP LOCKED` warning |
| 6.2 | Press a translation key (W/A/S/D/E/Q) | Soyuz translates, no `PROP LOCKED` warning |
| 6.3 | Periscope warning banner | No warning shown |

---

## Quick reference — minimum vs. nominal configuration

| Subsystem | Minimum to fly (side A only) | Nominal (both sides) |
|-----------|------------------------------|----------------------|
| PGS | `M1+`, left `ARM` | `M1+`, `M2+`, left `ARM`, right `ARM` |
| KDU | `M1+` | `M1+`, `M2+` (cross-feed closed) |
| DPO | `B+` (add `M1+` for extra attitude authority) | `M1+`, `M2+`, `B+` |
| SKD | `Off` | `Off`, K1–K4 closed |

**How the simulator checks the configuration:**

```
Side A pressurized  = EPKN1 AND PK1                (PGS)
Side B pressurized  = EPKN2 AND PK2                (PGS)
Manifold 1 fed      = EKG1 AND EKO1 AND (Side A OR (cross-feed AND Side B))   (KDU)
Manifold 2 fed      = EKG2 AND EKO2 AND (Side B OR (cross-feed AND Side A))   (KDU)
Rotation available  = (Manifold 1 AND DPO-M1) OR (Manifold 2 AND DPO-M2) OR (any manifold AND DPO-B)
Translation avail.  = any manifold fed AND DPO-B
```

### Common mistakes

- **Pressing `ARM` twice.** It toggles, so the second press disarms the PK valve again.
- **Opening KDU manifold 1 while only side B is pressurized** (or the other way round) with
  cross-feed closed. The manifold has no helium pressure and stays dead.
- **Forgetting `B+` on the DPO page.** You can rotate but not translate.
- **Leaving `SKD on`.** The thrusters still work, but the docking caution stays on.
