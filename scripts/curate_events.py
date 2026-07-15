#!/usr/bin/env python3
"""Build data/events.json from the curated backfill event list below.

Each entry in EVENTS is an editorial judgment made during the initial
backfill: a Trump statement/action judged significant for oil markets. The
script attaches supporting articles (matched by date + regex against
data/news/*.json), computes the same-day close-over-close move for every
tracked ticker, and writes data/events.json.

The nightly agent does NOT need this script — it appends new events directly
to data/events.json following the same schema (see the nightly-news-update
skill). Re-running this script rebuilds the backfill events and preserves any
event in events.json whose id is not in EVENTS.
"""

import json
import re
import sys

from omelib import DATA_DIR, load_config, write_json

# (id-suffix comes from the date) — fields:
#   date, title, summary, category, significance 1-5, direction (expected /
#   observed oil price impact: up | down | mixed), pattern (regex to pick
#   supporting articles on that date; optional extra_dates widens the net)
EVENTS = [
    dict(
        date="2025-01-20", slug="drill-baby-drill",
        title="Inauguration: 'drill, baby, drill' era begins",
        summary="Trump takes office, declares a national energy emergency and signs a wave of executive orders to expand fossil-fuel production and reverse offshore drilling bans. Oil slips on the supply-expansion outlook.",
        category="domestic-energy", significance=4, direction="down",
        pattern=r"drill, baby|inauguration|executive order tsunami|revoke.*offshore",
        extra_dates=["2025-01-21"],
    ),
    dict(
        date="2025-01-23", slug="opec-davos",
        title="Trump asks Saudi Arabia and OPEC to lower oil prices",
        summary="Speaking to Davos, Trump says he will ask Saudi Arabia and OPEC to 'bring down the cost of oil'. Crude falls on the jawboning.",
        category="opec", significance=3, direction="down",
        pattern=r"opec",
    ),
    dict(
        date="2025-01-31", slug="canada-mexico-tariffs",
        title="25% tariffs on Canada and Mexico; oil and gas tariffs threatened",
        summary="Trump confirms 25% tariffs on Canada and Mexico from Feb 1 and floats tariffs on oil and gas imports by Feb 18, rattling energy markets that depend on Canadian crude.",
        category="tariffs", significance=3, direction="mixed",
        pattern=r"tariff",
    ),
    dict(
        date="2025-02-04", slug="iran-max-pressure",
        title="'Maximum pressure' memorandum on Iran",
        summary="Trump signs a memorandum restoring the maximum-pressure campaign against Iran, aiming to drive its oil exports to zero. WTI jumps above $73 and energy stocks rally.",
        category="sanctions", significance=4, direction="up",
        pattern=r"maximum pressure|memorandum on iran",
    ),
    dict(
        date="2025-02-12", slug="putin-call",
        title="'Highly productive' Trump–Putin call starts Ukraine peace push",
        summary="A long Trump–Putin phone call kicks off Ukraine peace negotiations. Traders price in the eventual return of Russian barrels and oil sells off.",
        category="geopolitics", significance=3, direction="down",
        pattern=r"putin.*call|highly productive",
    ),
    dict(
        date="2025-02-27", slug="chevron-venezuela-revoked",
        title="Chevron's Venezuela oil license revoked",
        summary="Trump reverses Chevron's license to operate in Venezuela, tightening pressure on the Maduro regime and removing supply from the market. Crude rises.",
        category="sanctions", significance=3, direction="up",
        pattern=r"chevron.*venezuela|venezuela.*chevron",
    ),
    dict(
        date="2025-03-24", slug="venezuela-secondary-tariffs",
        title="25% 'secondary tariff' on buyers of Venezuelan oil",
        summary="Trump says any country buying Venezuelan oil or gas will pay a 25% tariff on all trade with the US — a novel sanctions-by-tariff tool. Oil rallies and Exxon hits 16-week highs.",
        category="tariffs", significance=3, direction="up",
        pattern=r"venezuela",
    ),
    dict(
        date="2025-03-30", slug="angry-at-putin",
        title="Trump 'very angry' at Putin, threatens Russian oil tariffs",
        summary="Trump threatens secondary tariffs on Russian oil if Putin stalls on Ukraine, marking a sharp turn from the February de-escalation trade.",
        category="sanctions", significance=2, direction="up",
        pattern=r"russian oil tariffs|very angry",
    ),
    dict(
        date="2025-04-02", slug="liberation-day-tariffs",
        title="'Liberation Day': sweeping reciprocal tariffs announced",
        summary="Trump unveils across-the-board reciprocal tariffs — 'worse than the worst case scenario' for analysts. Recession fears crush oil: USO drops ~7% the next day and keeps falling.",
        category="tariffs", significance=5, direction="down",
        pattern=r"tariff",
        extra_dates=["2025-04-03", "2025-04-04"],
    ),
    dict(
        date="2025-04-09", slug="tariff-pause",
        title="90-day tariff pause for allies; China isolated",
        summary="Trump pauses the new tariffs for most countries while raising them on China. Risk assets and oil snap back hard — USO +6.7%.",
        category="tariffs", significance=4, direction="up",
        pattern=r"paus.*tariff|tariff.*paus",
    ),
    dict(
        date="2025-05-01", slug="iranian-oil-buyers",
        title="'All purchases of Iranian oil must stop, NOW!'",
        summary="Trump posts that any country buying Iranian oil or petrochemicals will be barred from doing business with the US. Crude jumps on the supply threat to China's imports.",
        category="sanctions", significance=3, direction="up",
        pattern=r"iranian oil|iranian crude",
    ),
    dict(
        date="2025-05-13", slug="saudi-visit",
        title="Riyadh visit: $600B Saudi investment, olive branch to Iran",
        summary="On his Gulf tour Trump signs a $600B Saudi investment package, lifts Syria sanctions and offers Iran an 'olive branch' — with a warning of 'maximum pressure and beyond' if rejected.",
        category="geopolitics", significance=3, direction="up",
        pattern=r"saudi",
    ),
    dict(
        date="2025-06-13", slug="israel-strikes-iran",
        title="Israel strikes Iran; Trump: 'there's more to come'",
        summary="Israel launches strikes on Iran's nuclear program with Trump's foreknowledge. Trump warns of more to come unless Iran deals. Oil spikes nearly 7% — the biggest jump since 2022.",
        category="geopolitics", significance=5, direction="up",
        pattern=r"iran",
    ),
    dict(
        date="2025-06-17", slug="g7-early-exit",
        title="Trump exits G7 early, weighs joining strikes on Iran",
        summary="Trump leaves the G7 summit early for 'obvious reasons', convenes the Situation Room and posts that Iran's Supreme Leader is 'an easy target'. Oil and gold spike after hours.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"g7|situation room|supreme leader",
    ),
    dict(
        date="2025-06-23", slug="iran-ceasefire-drill-now",
        title="Ceasefire announced after US strikes; 'DRILL, AND I MEAN NOW'",
        summary="Days after US B-2s hit Fordow, Trump announces a 'complete and total' Israel–Iran ceasefire and orders the Energy Department to drill immediately. Oil gives back the entire war premium, USO -8%.",
        category="geopolitics", significance=5, direction="down",
        pattern=r"ceasefire|drill and i mean now|drill, and i mean now|early notice",
        extra_dates=["2025-06-24"],
    ),
    dict(
        date="2025-07-14", slug="russia-100-tariffs",
        title="100% tariffs on Russia threatened within 50 days",
        summary="Trump threatens 100% tariffs and secondary sanctions on Russia's oil buyers if no Ukraine deal within 50 days. The market reads the deadline as soft — oil actually slips.",
        category="sanctions", significance=2, direction="down",
        pattern=r"100% tariffs on russia|secondary sanctio",
    ),
    dict(
        date="2025-07-24", slug="chevron-venezuela-resumes",
        title="Chevron allowed back into Venezuela",
        summary="The administration reverses course and lets Chevron resume pumping Venezuelan oil, quietly adding supply back to the market.",
        category="sanctions", significance=2, direction="down",
        pattern=r"chevron",
        extra_dates=["2025-07-25"],
    ),
    dict(
        date="2025-07-30", slug="russia-10-day-ultimatum",
        title="Russia given 10 days to end the war; India tariffed over Russian oil",
        summary="Trump shortens Russia's deadline to 10 days and slaps 25% tariffs on India for buying Russian crude, briefly pushing oil toward $70.",
        category="sanctions", significance=3, direction="up",
        pattern=r"russia|india",
    ),
    dict(
        date="2025-09-16", slug="europe-russian-oil",
        title="Trump: Europe must stop buying Russian oil",
        summary="Trump conditions new Russia sanctions on NATO unity and demands Europe (calling out Hungary and Slovakia) stop funding the war through Russian energy purchases.",
        category="sanctions", significance=2, direction="up",
        pattern=r"europe must stop|russia",
    ),
    dict(
        date="2025-10-23", slug="russia-oil-sanctions",
        title="Sanctions hit Russian oil majors; Kremlin calls it 'an act of war'",
        summary="Sweeping US sanctions on Russia's biggest oil companies spark a broad energy rally — and, the same week, Trump moves to open almost all of the US coast to offshore drilling.",
        category="sanctions", significance=4, direction="up",
        pattern=r"russia",
        extra_dates=["2025-10-22"],
    ),
    dict(
        date="2025-11-14", slug="alaska-drilling",
        title="Biden-era limits on Alaska oil drilling reversed",
        summary="The administration reopens Alaska acreage to drilling as part of the supply push, while governors block the offshore plan in California and Florida.",
        category="domestic-energy", significance=2, direction="down",
        pattern=r"alaska",
    ),
    dict(
        date="2025-12-17", slug="venezuela-blockade",
        title="'Total and complete' blockade of sanctioned Venezuelan oil tankers",
        summary="Trump orders a naval blockade of sanctioned tankers in and out of Venezuela. Crude rises as betting markets put conflict odds above 50%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"blockade|venezuela",
    ),
    dict(
        date="2026-01-03", slug="venezuela-strike",
        title="US carries out 'large scale strike' against Venezuela",
        summary="Trump announces a large-scale military strike against Venezuela on Truth Social, upending the Maduro regime. Energy markets brace for a supply and control shake-up.",
        category="geopolitics", significance=5, direction="up",
        pattern=r"venezuela",
        extra_dates=["2026-01-05"],
    ),
    dict(
        date="2026-01-08", slug="venezuela-oil-500-tariff",
        title="Venezuela's oil 'controlled by me'; 500% tariff plan for Russian-oil buyers",
        summary="Trump claims Venezuela will hand the US 50 million barrels with proceeds 'controlled by me', and greenlights a 500% tariff plan to choke off Russian oil sales to China, India and Brazil. USO +4.1%.",
        category="sanctions", significance=4, direction="up",
        pattern=r"venezuela|500% tariff",
        extra_dates=["2026-01-07"],
    ),
    dict(
        date="2026-01-12", slug="iran-business-ban",
        title="Doing business with Iran means losing US market access",
        summary="As protests spread inside Iran, Trump posts that 'effective immediately' any country doing business with Iran cannot do business with the United States — max pressure returns at a new level.",
        category="sanctions", significance=3, direction="up",
        pattern=r"iran",
    ),
    dict(
        date="2026-01-29", slug="energy-emergency-armada",
        title="National emergency executive order; 'large armada' heads toward Iran",
        summary="Trump signs a national-emergency executive order on energy and says an armada 'even larger than Venezuela' is heading toward Iran while insisting Tehran wants a deal.",
        category="geopolitics", significance=3, direction="up",
        pattern=r"national emergency|armada",
        extra_dates=["2026-01-30"],
    ),
    dict(
        date="2026-02-18", slug="diego-garcia",
        title="Diego Garcia 'may be necessary'; strike odds spike to 74%",
        summary="Trump says the Diego Garcia bomber base may be needed to 'eradicate a potential attack' as Iran ignores his red lines. Prediction-market strike odds surge and oil jumps almost 5%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"diego garcia|red lines",
    ),
    dict(
        date="2026-03-02", slug="big-wave",
        title="War underway: 'the big wave is yet to come'",
        summary="With the US now striking Iran, Trump tells CNN the 'big wave' of the war is still ahead and muses about Iran's succession plan. Oil gains over 6%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"big wave|medal of honor|last best chance",
    ),
    dict(
        date="2026-03-06", slug="if-they-rise-they-rise",
        title="Oil at $88: 'If they rise, they rise'",
        summary="Trump shrugs off $88 oil as his team downplays a Treasury oil-futures trading scandal. Crude rips 13% higher in the largest one-day move of the war so far.",
        category="geopolitics", significance=5, direction="up",
        pattern=r"if they rise|treasury oil futures|defy president",
        extra_dates=["2026-03-05"],
    ),
    dict(
        date="2026-03-12", slug="higher-oil-makes-money",
        title="'When oil prices go up, we make a lot of money'; SPR released",
        summary="Trump reframes the price spike as a win for the top-producer US while the Energy Department releases strategic reserves to supply Asia. Oil still jumps almost 10%.",
        category="domestic-energy", significance=4, direction="up",
        pattern=r"largest oil producer|reserves|makes.*money|higher oil",
    ),
    dict(
        date="2026-03-23", slug="productive-talks-pause",
        title="'Very good and productive' talks with Iran; 5-day strike pause",
        summary="Trump announces productive US–Iran talks and orders a five-day pause on strikes — which Iranian media promptly deny. Oil plunges 9% on the de-escalation headline.",
        category="geopolitics", significance=5, direction="down",
        pattern=r"productive talks|postpones strikes|strong talks",
    ),
    dict(
        date="2026-03-27", slug="hormuz-94-closed",
        title="Talks 'going very well' but Strait of Hormuz is 94% closed",
        summary="Trump says negotiations are going well even as Hormuz — the corridor for a fifth of global oil — is nearly shut. The supply reality beats the diplomacy: crude +6%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"hormuz",
    ),
    dict(
        date="2026-03-30", slug="destroy-iran-oil-sector",
        title="Threat to destroy Iran's entire oil sector; crude hits $100",
        summary="With a new 'more reasonable regime' supposedly in discussions, Trump threatens to destroy Iran's oil infrastructure outright. WTI crosses $100 for the first time in the conflict.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"oil sector|100|regime",
    ),
    dict(
        date="2026-04-02", slug="stone-age",
        title="'Stone Age' for Iran: strikes to continue 'two to three weeks'",
        summary="Trump vows continued bombing and declares America 'totally independent' of Middle East oil as Iran tolls ships through Hormuz. Oil tops $110; USO surges 11% with the futures–equities divergence at a 20-year record.",
        category="geopolitics", significance=5, direction="up",
        pattern=r"stone age|two to three weeks|totally independent",
    ),
    dict(
        date="2026-04-08", slug="ceasefire-talks-crash",
        title="Iran ceasefire talks: oil plunges 17%",
        summary="Trump posts that the US 'will work closely with Iran', floats tariff and sanctions relief and even a Hormuz 'joint venture'. The war premium evaporates — the biggest oil crash of the conflict.",
        category="geopolitics", significance=5, direction="down",
        pattern=r"ceasefire|work closely with iran|joint venture|truce",
    ),
    dict(
        date="2026-04-17", slug="hormuz-reopens",
        title="'Strait of Hormuz is completely open and ready for business'",
        summary="Trump declares Hormuz open with Iranian mines being cleared 'with the help of the U.S.A.' and says Iran agreed never to close the strait again. Crude drops another 8%.",
        category="geopolitics", significance=4, direction="down",
        pattern=r"hormuz",
    ),
    dict(
        date="2026-04-21", slug="expect-to-be-bombing",
        title="'I expect to be bombing' — truce extension ruled out",
        summary="Live on CNBC Trump says he expects to resume bombing Iran and claims total control of Hormuz as the ceasefire clock runs out. Oil rebounds nearly 6%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"expect to be bombing|totally control|truce extension",
        extra_dates=["2026-04-20"],
    ),
    dict(
        date="2026-04-29", slug="extended-blockade",
        title="Extended blockade: Iran 'choking like a stuffed pig'",
        summary="Trump tells aides to prepare for a long naval blockade of Iran, rejects Tehran's offer, and meets oil CEOs about the war's energy fallout. Crude +8%.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"blockade|stuffed pig|get smart",
    ),
    dict(
        date="2026-05-06", slug="hormuz-open-to-all",
        title="'Hormuz will be open to all if Iran agrees' — oil crashes 8%",
        summary="A peace-framed post ('if they don't agree, the bombing starts') sends crude down 8% — amid scrutiny of a $920M oil short placed minutes before the announcement.",
        category="geopolitics", significance=4, direction="down",
        pattern=r"open to all|920m|too soon",
    ),
    dict(
        date="2026-05-20", slug="venezuela-oil-texas",
        title="Venezuelan oil flows to Texas as supertankers cross reopened Hormuz",
        summary="Trump says seized Venezuelan crude is arriving in Texas, Louisiana and Alaska while supertankers cross the strait — supply relief that outweighs his 'hit Iran even harder' talk. Oil -6%.",
        category="opec", significance=3, direction="down",
        pattern=r"venezuelan oil|supertanker|finish it up",
    ),
    dict(
        date="2026-06-01", slug="dont-care-negotiations",
        title="'I don't care' if Iran negotiations are over",
        summary="Trump tells CNBC he isn't worried about oil prices if Iran blocks Hormuz again, while Truth Social posts insist talks continue 'at a rapid pace'. Oil pops 5% on the brinkmanship.",
        category="geopolitics", significance=3, direction="up",
        pattern=r"don't care|rapid pace|productive call",
    ),
    dict(
        date="2026-06-16", slug="hormuz-peace-deal",
        title="Hormuz peace deal: strait 'fully open by Friday'",
        summary="Trump announces the strait will fully reopen under a deal that lets Tehran immediately sell oil. Goldman cuts its Brent target to $80 and the war premium unwinds for good.",
        category="geopolitics", significance=5, direction="down",
        pattern=r"hormuz|fully open|trump-iran deal",
    ),
    dict(
        date="2026-07-08", slug="ceasefire-over",
        title="Iran ceasefire declared 'over': 'will probably hit them again tonight'",
        summary="Trump calls the interim agreement with Iran dead and talks 'a waste of time', threatens to retake Kharg Island and re-impose the Hormuz blockade after Iranian boat attacks. Oil jumps to $75.",
        category="geopolitics", significance=4, direction="up",
        pattern=r"ceasefire|hit them again|kharg|blockade back",
    ),
    dict(
        date="2026-07-13", slug="taking-over-strait",
        title="'We're taking over the Strait' — US to be paid guardian of Hormuz",
        summary="Trump says the US will control the Strait of Hormuz, charge a 20% toll on transiting cargo and strike Iran's remaining strait capabilities: 'Iran didn't get anything from me.' Crude rips 8.4% higher.",
        category="geopolitics", significance=5, direction="up",
        pattern=r"strait|hormuz|guardian",
    ),
    dict(
        date="2026-07-14", slug="hormuz-toll-walkback",
        title="Hormuz open to all but Iran; 20% toll floated, then abandoned",
        summary="Trump reopens the strait to all traffic except Iran and pushes a 20% transit fee — dropped a day later in exchange for 'record' Gulf investments, as he declares 'oil is flowing like never before'. Prices stay elevated with 10% of global refining offline.",
        category="geopolitics", significance=3, direction="mixed",
        pattern=r"hormuz|toll|20%|oil is flowing",
        extra_dates=["2026-07-15"],
    ),
    dict(
        date="2026-06-24", slug="doj-big-oil-probe",
        title="DOJ ordered to probe Big Oil over pump prices",
        summary="With crude down but gasoline still at $3.92, Trump orders a Justice Department investigation into oil companies 'gouging' Americans: 'Gasoline prices better start dropping'. Energy equities sink.",
        category="domestic-energy", significance=4, direction="down",
        pattern=r"doj|gouged|big oil",
    ),
]


def main() -> None:
    config = load_config()
    symbols = [t["symbol"] for t in config["tickers"]]

    # date -> {symbol: pct move close-over-close}
    moves: dict[str, dict[str, float]] = {}
    for sym in symbols:
        bars = json.loads((DATA_DIR / "prices" / f"{sym}.json").read_text())["bars"]
        for prev, cur in zip(bars, bars[1:]):
            pct = (cur["close"] - prev["close"]) / prev["close"] * 100
            moves.setdefault(cur["date"], {})[sym] = round(pct, 2)

    news_by_date: dict[str, list[dict]] = {}
    for path in sorted((DATA_DIR / "news").glob("20??-??.json")):
        for a in json.loads(path.read_text()):
            news_by_date.setdefault(a["datetime"][:10], []).append(a)

    events_path = DATA_DIR / "events.json"
    existing = json.loads(events_path.read_text()) if events_path.exists() else []
    backfill_ids = {f"{e['date']}-{e['slug']}" for e in EVENTS}
    kept = [e for e in existing if e["id"] not in backfill_ids]

    built = []
    for e in EVENTS:
        rx = re.compile(e["pattern"], re.IGNORECASE)
        dates = [e["date"]] + e.get("extra_dates", [])
        matched = [a for d in dates for a in news_by_date.get(d, []) if rx.search(a["headline"])]
        articles = [
            {
                "headline": a["headline"],
                "source": a["source"],
                "url": a["url"],
                "datetime": a["datetime"],
            }
            for a in matched[:4]
        ]
        if not articles:
            print(f"WARNING: no articles matched for {e['date']} {e['slug']}", file=sys.stderr)
        built.append(
            {
                "id": f"{e['date']}-{e['slug']}",
                "date": e["date"],
                "title": e["title"],
                "summary": e["summary"],
                "category": e["category"],
                "significance": e["significance"],
                "direction": e["direction"],
                "moves": moves.get(e["date"], {}),
                "articles": articles,
            }
        )

    out = sorted(built + kept, key=lambda ev: ev["date"])
    write_json(events_path, out)
    print(f"Wrote {len(out)} events ({len(built)} backfill, {len(kept)} kept)")


if __name__ == "__main__":
    main()
