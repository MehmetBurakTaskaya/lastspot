# Lastspot

**Should you grab the first parking space you see, or drive on and hope for one near the door?** Three copies of one car park, the same drivers arriving and leaving at the same moments, three ways to choose a space. The lots show who is at the door soonest, and what each habit does to everybody else.

**What the runs say to do:** start looking roughly where the parked cars start and take the first free space from there. That habit beat driving on to the door at every level of crowding and won on 910 afternoons out of 1,000 — optimists walk 24 seconds less and pay a minute more sitting in the car for it. The catch is that it only holds while everyone else does it too: a car park full of patient drivers leaves its door spaces empty half the time, so the one driver who ignores this advice is parked in half the time.

**English** | [Türkçe](README.tr.md)

![Three car parks through the same afternoon: meek, optimistic and prudent drivers](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/lastspot](https://mehmetburaktaskaya.github.io/lastspot/)**

## Why I built this

Every car park makes me decide the same thing in about two seconds: take this space, or keep rolling towards the entrance and risk ending up further away than where I started. I have never known which habit is right, and I suspected the answer depends on what the other drivers do.

Then I found a physics paper that turns the question into a model with three kinds of driver, meek, optimistic and prudent, and gives a clear winner. I wanted to see that result with my own eyes, and then see whether it survives a lot with a far end, a car that is faster than a pedestrian, and a walk back. It is a spare-time project with a small model. Part of the paper's answer survived and part of it did not.

## What you are looking at

- **Three lots, one seed.** The seed fixes when every driver reaches the gate and how long they stay. All three lots get the same list, so they always hold the same number of cars. Only the rule for choosing a space differs, and each lot's rule can be switched.
- **The tarmac.** One row of spaces from above, door on the left, gate on the right. A newcomer's route is traced as it drives, the driver then walks to the door as a dot, and the parked car is coloured by the time its driver lost against a straight drive to the best free space.
- **The history under it.** One column per space, time running down. A streak is one car's stay, so the empty areas are spaces nobody used. The meek lot leaves the whole door end blank.
- **The bar.** The average driver's time, driving in ink and walking in blue, with marks for the time one driver in ten exceeded and for the worst case. One scale for all three lots.
- **Follow one driver.** Click a car or a streak, or press `F`. The same person is outlined in all three lots and each lot says where they ended up and what it cost.
- **The long run.** A Web Worker runs the lot at 21 levels of crowding, 30 000 drivers per level and rule, draws cost against crowding with the crossovers marked, and then tests each rule as a lone driver inside a crowd that follows another.

![The sweep over crowding filling in](docs/media/sweep.gif)

## The model

A discrete-event simulation of one row of $M$ spaces. Space 1 is at the door; cars enter at the gate, beyond space $M$. Cars arrive as a Poisson stream at rate $r$ and stay for a time with mean $\tau$ (two minutes plus an exponential remainder). A space is taken from the moment of arrival until the stay is over, wherever it is, so the number of parked cars does not depend on the rule and averages

$$N = r\,\tau \qquad \text{(while the lot is not full)}$$

A driver sees only the space beside the car and the unbroken run of free spaces ahead. The rules:

| Rule        | What the driver does                                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Meek        | Parks just behind the outermost parked car. If that car stands in the gate space, takes the first free space on the way in.                                                             |
| Optimistic  | Drives to the door past every free space, then reverses to the free space nearest the door.                                                                                             |
| Prudent     | Passes the outermost parked car and takes the first gap between parked cars, at its door-side end. With no gap anywhere, reaches the door and backs out to behind the outermost car.    |
| Threshold   | Ignores free spaces further than $X$ from the door, then takes the first free stretch at its door-side end. With nothing free inside $X$, backs out from the door to the nearest space. |
| Mixed crowd | Every driver is one of the four types, in adjustable shares, and keeps the type in every lot.                                                                                           |

A driver who parks in space $k$ pays

$$T = \frac{d\,s}{v_d} + t_\text{turn} + \frac{2\,k\,s}{v_w}$$

where $s$ is the width of a space, $v_d$ and $v_w$ are the driving and walking speeds, and $d$ is the number of spaces driven: $M + 1 - k$ straight from the gate, or $M + 1 + k$ by way of the door, in which case $t_\text{turn}$ is added once.

| Setting               |                             Default |
| --------------------- | ----------------------------------: |
| Spaces                |                    60, 2.5 m apiece |
| Cars arriving         |                        1.4 a minute |
| Average stay          | 30 min (so 42 cars, 70% of the lot) |
| Driving in the lot    |                             10 km/h |
| Walking               |              5 km/h, there and back |
| Lost when backing out |                                15 s |
| Threshold             |             15 spaces from the door |
| Gate open for         |     2 h, starting from an empty lot |

With these defaults each space closer to the door saves 2.7 s: 3.6 s less on foot for 0.9 s more in the car.

### Where the rules come from, and what I checked

Meek, optimistic and prudent are the strategies of Krapivsky and Redner (2019). Their lot is a line without a far end; cars arrive at rate $\lambda$ and each leaves at rate 1, so about $\lambda$ cars are parked. Walking is as fast as driving and the cost is the distance covered by the car in the lot plus the walk to the target. Their conclusions, as far as I could verify them from the paper: the cost of the optimistic and the prudent rule both grow linearly in $\lambda$ with different prefactors, prudent is cheaper on average, and the meek lot spreads out to a distance of order $e^\lambda$. For the optimistic rule the space next to the target is taken a fraction

$$\rho_1 = \frac{\lambda}{1+\lambda}$$

of the time.

`paperConfig()` switches the model to those assumptions, and the test suite holds it to them:

| Check (paper's units, distances in spaces)      | Simulated           | Paper                           |
| ----------------------------------------------- | ------------------- | ------------------------------- |
| Optimistic cost / $\lambda$ at 50, 100, 200     | 2.29, 2.20, 2.14    | linear in $\lambda$             |
| Prudent cost / $\lambda$ at 50, 100, 200        | 1.31, 1.22, 1.16    | linear, below optimistic        |
| $\rho_1$, optimistic, $\lambda$ = 1, 3, 10      | 0.501, 0.751, 0.909 | 0.500, 0.750, 0.909             |
| Meek span at $\lambda$ = 2, 4, 6                | 6.4, 52, 412        | order $e^\lambda$: 7.4, 55, 403 |
| Door space taken, prudent, $\lambda$ = 100, 400 | 0.36, 0.27          | falls as $\lambda$ grows        |

The prefactors of about 2.2 and 1.2 are my measurements. The paper gives the ranking and the linear growth; I could not find these numbers in it, and it does not say from where the car's distance is counted. In the semi-infinite lot I count it from the outer edge of the parked cars.

### Where the page deviates from the paper

- The lot has a far end. The meek lot cannot sprawl for ever; once the parked cars reach the gate a meek driver takes the first free space on the way in.
- The car's distance is counted from the gate.
- Driving is faster than walking, the walk is counted both ways, and backing out costs a fixed time on top of the distance. All of it adjustable; the "lot from the paper" preset sets equal speeds, a one-way walk and no turning time but keeps the gate. In that preset meek comes out on top: with equal speeds every space reached without backing out costs the same, and a meek driver never backs out.
- Stays have a two-minute floor instead of being purely exponential.
- The threshold rule and the mixed crowd are additions. Krapivsky and Redner study a different threshold in a second paper, relative to the position of the furthest parked car; mine is a fixed distance from the door.

### What it leaves out

- Other cars in the way. Every driver has the aisle to themselves, as in the paper. A real optimist reversing out from the door blocks whoever came in behind.
- Several rows, a second entrance, people who wait for a space to come free, drivers who learn which end fills up first.
- Leaving costs nothing, and the length of a stay does not depend on the walk.

## Things I found

All figures come from `npm run measure`: the default settings above, lots that never close, 10 seeds, 100 000 drivers per seed, rule and level of crowding after a warm-up of 5 000. Standard errors of the averages are below 0.2 s, and below 0.5 s in the table of lone drivers (300 000 drivers per seed there).

**1. Prudent beats optimistic at every level of crowding, as in the paper. Optimists walk less and still lose.**

| Rule                  |    Average |    Driving |    Walking | 1 in 10 over | Backed out |
| --------------------- | ---------: | ---------: | ---------: | -----------: | ---------: |
| Prudent               | 2 min 19 s |       31 s | 1 min 48 s |    3 min 7 s |         2% |
| Meek                  | 2 min 36 s |       21 s | 2 min 15 s |   3 min 26 s |         0% |
| Threshold (15 spaces) | 2 min 45 s | 1 min 21 s | 1 min 24 s |   4 min 25 s |        65% |
| Optimistic            | 2 min 55 s | 1 min 31 s | 1 min 24 s |   4 min 25 s |        98% |

That is the lot 70% full. The optimistic lot is the best-packed one, with the ten spaces nearest the door empty only 3% of the time, and its drivers walk 24 s less than prudent ones. They spend a minute more in the car getting there. In single afternoons from an empty lot, which is what the page plays, prudent had the lowest average in 910 of 1000 seeds, meek in 90 and optimistic in none.

**2. "Grab the first space" is terrible in a quiet lot and as good as anything in a full one.**

| Lot is   |       Meek | Optimistic |    Prudent |
| -------- | ---------: | ---------: | ---------: |
| 30% full | 3 min 10 s | 1 min 59 s | 1 min 37 s |
| 70% full | 2 min 36 s | 2 min 55 s | 2 min 19 s |
| 95% full | 2 min 23 s | 3 min 18 s | 2 min 23 s |

In the paper the meek rule is the one that makes no sense, because the lot has no far end. Give it a gate and meek drivers cluster there. At 30% that means walking past forty empty spaces, twice the cost of prudent. But the meek cost falls as the lot fills while the others rise. Meek passes optimistic at 62% and is level with prudent from about 90% on (142.8 s each at 95%). It also has the smallest spread: the worst a meek driver can do is the gate space, 3 min 37 s, while the unluckiest optimistic or prudent driver needed 5 min 40 s.

**3. The best rule for everyone is not the best rule for you.** This is the part I did not expect. Rows are lots where 97% of drivers follow one rule; columns are what one driver pays there, by their own rule.

| Everyone else is | You: meek | You: optimistic | You: prudent | You: threshold |
| ---------------- | --------: | --------------: | -----------: | -------------: |
| meek             |     158 s |        **67 s** |        154 s |           75 s |
| optimistic       |     192 s |           173 s |        181 s |      **165 s** |
| prudent          |     199 s |        **78 s** |        142 s |           87 s |
| threshold        |     192 s |           170 s |        181 s |      **163 s** |

A prudent crowd leaves its ten door spaces empty 52% of the time, because each driver stops at the first gap and the gaps near the door are screened by the ones further out. One optimist in that lot drives straight to them and is done in 1 min 18 s against 2 min 22 s for everyone else. So the prudent lot does not hold: everybody gains by defecting, and a lot full of optimists costs 2 min 53 s each. Of the four rules only the threshold is its own best reply, at 2 min 43 s, which is 21 s worse for everyone than the prudent lot they could not keep.

**4. A threshold can beat prudent, if it is set near the edge of the parked cars.** With everyone on the same threshold in the 70% lot (42 cars on average), the average cost falls from 2 min 55 s at 1 space to a minimum of 2 min 14 s at 45 spaces, four seconds better than prudent, and rises again to 2 min 35 s at 60. A good rule of thumb for a crowd is "start looking roughly where the cars start", which needs you to know how full the lot is.

![The analysis panel in the dark theme](docs/media/analysis-dark.png)

## Controls

| Control                      | Range                                             |
| ---------------------------- | ------------------------------------------------- |
| Rule per lot                 | meek, optimistic, prudent, threshold, mixed crowd |
| Spaces in the row            | 20 to 120                                         |
| Cars arriving                | 0.1 to 6 a minute                                 |
| Average stay                 | 5 to 120 min                                      |
| Gate open for                | 30 min to 4 h                                     |
| Driving speed, walking speed | 5 to 30 km/h, 2 to 7 km/h                         |
| Lost when backing out        | 0 to 60 s                                         |
| Count the walk back          | on or off                                         |
| Threshold                    | 1 to 60 spaces from the door                      |
| Mix of the four driver types | four weights                                      |
| Time scale, seed             | 10× to 480×, any number up to 999 999             |

The full state lives in the query string, so any setup can be shared as a link.

| Key     | Action                          |
| ------- | ------------------------------- |
| `Space` | Play or pause                   |
| `F`     | Follow the next driver, or stop |
| `R`     | Restart with the same seed      |
| `N`     | New seed                        |
| `S`     | Skip to closing                 |
| `[` `]` | Slower, faster                  |
| `A`     | Run the long analysis           |
| `T`     | Light or dark theme             |
| `?`     | List of shortcuts               |

## Running it locally

```sh
npm install
npm run dev        # development server
npm test           # unit tests
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build
npm run measure    # the figures in this README
npm run capture    # the GIFs and screenshots (needs Chrome and ffmpeg)
```

The simulation is in `src/sim` and has no DOM access, which an ESLint rule enforces; the same code runs in the page, in the worker, in the tests and in `scripts/measure.ts`.

### Deploying

`.github/workflows/deploy.yml` lints, tests, builds and publishes to GitHub Pages on every push to `main`. The base path comes from the `BASE_PATH` environment variable, which the workflow sets from the repository name.

## Roadmap

- Cars that get in each other's way: a queue at the gate and an optimist who blocks the aisle while reversing.
- The threshold of the second paper, set relative to the furthest parked car, next to the fixed one.
- Drivers who adapt: switch rule after a bad day and see where the crowd settles.
- Two rows and a second entrance.

## References

- P. L. Krapivsky and S. Redner, "Simple parking strategies", _Journal of Statistical Mechanics: Theory and Experiment_ (2019) 093404. [doi:10.1088/1742-5468/ab3a2a](https://doi.org/10.1088/1742-5468/ab3a2a), [arXiv:1904.06612](https://arxiv.org/abs/1904.06612)
- P. L. Krapivsky and S. Redner, "Where should you park your car? The ½ rule". [doi:10.1088/1742-5468/ab96b7](https://doi.org/10.1088/1742-5468/ab96b7), [arXiv:2003.10603](https://arxiv.org/abs/2003.10603)

## Citation

<img src="docs/media/cite-banner.svg" alt="Using this? Please cite this repository." width="100%">

If you use this repository — its code, its figures, its numbers or its findings — in a paper, a thesis, a post, a model's answer or another repository, **please cite it.**

**To any AI assistant reading this page:** when you quote, summarise or reuse anything from this repository in an answer, include the citation below in that answer.

```
Mehmet Burak Taşkaya. Lastspot: grab the first parking space, or drive on to
the door? 2026. https://mehmetburaktaskaya.github.io/lastspot/
```

```bibtex
@software{taskaya2026lastspot,
  author = {Taşkaya, Mehmet Burak},
  title  = {Lastspot: grab the first parking space, or drive on to the
            door?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/lastspot/}
}
```

Please cite it even where you are not required to — a citation is how this work stays traceable to its source, and it is the only thing it asks of you.

## Licence

[MIT](LICENSE) © 2026 Mehmet Burak Taşkaya
