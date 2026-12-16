# Umamusume Team Trials Planner

A free, unofficial planner for the **Team Trials** mode of *Umamusume: Pretty Derby* (Global version).

**Use it here: https://kizuseirei.github.io/Uma_TT_Planner/**

![The planner with a full team](images/preview.png)

## What it does

Team Trials uses five teams of three trainees: Sprint, Mile, Medium, Long and Dirt. The planner lets you put a lineup together and spots common problems before you race:

- **Every Global trainee and outfit**, with portrait, star rarity and aptitude grades. You can search them and filter by track, distance and running style, down to a grade you choose.
- **Drag and drop** trainees into slots, or tap one and then tap a slot (this works on phones). Drag filled slots onto each other to swap them.
- **Aptitude checks:** each slot outlines the track, distance and running style it uses, and turns red if one of them is below A.
- **Running styles:** tap a position to set a trainee's style. The planner warns when two teammates share one.
- **Skill checks:** each slot shows the trainee's unique skill and both gold skills. Skills that can't activate in that slot are crossed out, and the planner points out when only the evolved version would work. Hover or tap a skill for its requirements, with a link to GameTora's condition viewer.
- **One of each character:** a character can only be on the team once, whatever the outfit.
- **Share and save:** the whole team is stored in a short link you can share. Your own team is also saved in your browser for your next visit.
- **Light and dark theme.**

## Data

Character and skill data comes from [GameTora](https://gametora.com/umamusume) and is used with the creator's permission. A GitHub Action checks once a week whether GameTora's data has changed, and only downloads it when it has. New trainees show up without anyone having to update the site by hand.

## Background

This project was inspired by [uma-tt-team-builder](https://github.com/EKZB001/uma-tt-team-builder) by EKZB001. It is a separate, from-scratch version built around automatic data updates, so new trainees keep appearing as they're released.

## Running it yourself

It's a plain static site (HTML, CSS and JavaScript, no build step). The page loads its data with `fetch`, so open it through a local web server instead of double-clicking the file, for example:

```
python -m http.server
```

Then visit http://localhost:8000. The data updater is `scripts/update-data.mjs` and needs Node 18 or newer.

## Credits

- Character data from [GameTora](https://gametora.com/umamusume).
- *Umamusume: Pretty Derby* and all related characters and images are © Cygames, Inc. This is an unofficial fan project and isn't affiliated with or endorsed by Cygames.
- Privacy: no cookies and no accounts; the team is saved only in your browser. Anonymous visitor counts come from Cloudflare Web Analytics, which is cookieless. Details in the [privacy policy](https://kizuseirei.github.io/Uma_TT_Planner/privacy.html).
- Made by [KizuSeirei](https://github.com/KizuSeirei). The code is under the [MIT License](LICENSE); the game's characters and images are not.
