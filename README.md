<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
<div align="center">

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stars][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![License][license-shield]][license-url]
[![Hackathon][hackathon-shield]][repo-url]

</div>

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/YOUR_ORG/aeroguard-v2">
    <img src="docs/images/logo.png" alt="AeroGuard logo" width="96" height="96">
  </a>

  <h3 align="center">AeroGuard v2</h3>

  <p align="center">
    The Cold-Morning Air Plan: a 24-hour plan, delivered before you get out of bed, that says when to air your room, when to run an air purifier and where to set the heating.
    <br />
    <a href="docs/"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://YOUR_DEMO_URL">View Demo</a>
    ·
    <a href="https://YOUTUBE_OR_LOOM_LINK">Watch Video</a>
    ·
    <a href="https://github.com/YOUR_ORG/aeroguard-v2/issues/new?labels=bug">Report Bug</a>
    ·
    <a href="https://github.com/YOUR_ORG/aeroguard-v2/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TAGS -->
<div align="center">

`#air-quality` `#indoor-air` `#co2` `#pm25` `#ventilation` `#smog` `#asthma` `#energy-saving` `#thermal-comfort` `#monte-carlo` `#aws` `#bedrock` `#serverless` `#nextjs` `#python` `#hackathon`

</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#the-problem">The Problem</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li><a href="#preview">Preview</a></li>
    <li><a href="#features">Features</a></li>
    <li><a href="#how-it-works">How It Works</a></li>
    <li><a href="#architecture">Architecture</a></li>
    <li><a href="#getting-started">Getting Started</a></li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#validation">Validation</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

[![AeroGuard Screen Shot][product-screenshot]](https://YOUR_DEMO_URL)

**Make a cold morning easier.** AeroGuard v2 lives at the wake-up moment. At a time you choose it sends a **Morning Plan**, and at 9pm it sends **Tonight's Plan** (window shut, cracked, or purifier?). It removes the guesswork from the most dreaded decision of a cold morning: whether to open a window.

> **Meet Priya (fictional).** She looks after her father, 71, who has asthma. It is 6:45am, 5 °C outside, smog in the forecast, and his bedroom has been shut all night. Should she open the window? For how long? When?
>
> AeroGuard answers in clock times: *"Purifier 6:45 to 8:30, window open 8 minutes at 1:20pm, heating at 19 °C."*

### The Problem

Three needs pull in different directions:

| Need | What helps | What hurts |
|------|-----------|------------|
| Low CO₂ | More outdoor air | Cold, heating cost |
| Low PM2.5 | Less outdoor air, or filtration | Stale air if you just close up |
| Warmth | Less outdoor air | CO₂ build-up |

What the research shows:

- A sleeping adult emits about 11 L/h of CO₂. In a closed bedroom it builds up overnight, and sleep quality is adversely affected above roughly 1,150 ppm.
- Researchers recommend roughly one air change per hour in a bedroom to keep CO₂ under 800 ppm.
- Cold is not harmless: WHO housing guidance links cold indoor temperatures with asthma symptoms.
- In smog season, outdoor PM2.5 enters through open windows and leaks.

On a cold winter morning people have no way to know **when**, and for **how long**, they can air a room without letting in smog or throwing away heat, and no way to know whether a purifier would be enough. They guess, and vulnerable people pay for wrong guesses.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![Next][Next.js]][Next-url]
* [![React][React.js]][React-url]
* [![TypeScript][TypeScript]][TypeScript-url]
* [![Tailwind][Tailwind]][Tailwind-url]
* [![Python][Python]][Python-url]
* [![NumPy][NumPy]][NumPy-url]
* [![SciPy][SciPy]][SciPy-url]
* [![AWS][AWS]][AWS-url]
* [![Bedrock][Bedrock]][Bedrock-url]

Full stack: Next.js 15.5.x (App Router), Tailwind, shadcn/ui, Recharts, TanStack Query, Zod · Python 3.12, NumPy, SciPy, Pydantic, pythermalcomfort · AWS CDK (TypeScript) · Lambda, Step Functions, EventBridge Scheduler, DynamoDB, SNS/SES, API Gateway, Amplify Hosting, Cognito (optional), CloudWatch, S3, Bedrock · pytest, Hypothesis, Vitest/Playwright.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- PREVIEW -->
## Preview

<div align="center">

[![Watch the demo video](docs/images/video-thumbnail.png)](https://YOUTUBE_OR_LOOM_LINK)

*▶ Click to watch the 90-second demo*

</div>

| Morning Plan | 24-hour timeline | Trade-off chart |
|:---:|:---:|:---:|
| ![Morning plan](docs/images/morning-plan.png) | ![Timeline](docs/images/timeline.png) | ![Pareto](docs/images/tradeoff.png) |

| Confidence badge | Comfort floor | Validation panel |
|:---:|:---:|:---:|
| ![Confidence](docs/images/confidence.png) | ![Comfort floor](docs/images/comfort-floor.png) | ![Validation](docs/images/validation.png) |

![Demo GIF](docs/images/demo.gif)

> Replace the files in `docs/images/` with your own screenshots, GIF and video thumbnail.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- FEATURES -->
## Features

- **Room setup in under a minute.** Describe it in one sentence ("3 by 4 m bedroom, one north window, two sleepers") and Bedrock fills the form.
- **Morning Plan.** Push or email at wake time with the best airing slot, purifier schedule and heater setting.
- **Tonight's Plan.** 9pm advice on window shut, cracked, or purifier overnight.
- **24-hour timeline.** CO₂, PM2.5 and temperature with p10 to p90 uncertainty bands and action chips.
- **Trade-off (Pareto) chart.** Cheapest, cleanest and balanced plans with a priority slider.
- **Comfort floor.** A temperature the plan never breaks, with a vulnerable-person preset (20 °C).
- **Confidence badge.** Shows data source, age and distance. Stale, coarse or distant data makes the plan cautious, and says why.
- **Do-nothing comparison.** "If you do nothing, CO₂ reaches X by 6pm."
- **Cost estimate.** Heating cost shown next to exposure.
- **Validation panel.** Analytic tests, literature benchmark and 30-day replay results.
- **Anti-nag notifications.** Only when the plan changes materially, plus one "close the window" reminder. Quiet hours respected.

**Stretch:** station bias correction, one-tap "I opened the window" feedback, second room, caregiver sharing, manual CO₂ calibration, illustrative airflow animation.

**Out of scope:** camera scanning, 3D reconstruction, CFD, infection-risk claims, medical advice, device control.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- HOW IT WORKS -->
## How It Works

1. **Physics first.** A single well-mixed zone with coupled mass and heat balances for CO₂, PM2.5 and a two-node RC heat model (air node plus wall/furniture node), fast enough to simulate thousands of plans in NumPy.
2. **Plan search.** Candidate plans: window start every 15 minutes, duration 0 to 20 minutes, cracked or wide, purifier windows, heater setpoint 18 to 21 °C. Each is simulated over 24 hours, and the Pareto front is kept across occupied-time CO₂ exposure, PM2.5 exposure and energy cost, subject to the comfort floor.
3. **Robustness.** 200 to 500 Monte Carlo samples of uncertain parameters from literature ranges. Plans are scored on their **80th-percentile** outcome, not the average.
4. **Data confidence.** Every outdoor value is tagged with source, resolution and age. Low confidence makes the plan cautious.
5. **LLM as explainer only.** Bedrock receives the planner's numbers as JSON and writes the reason. A validator rejects any number in the text that is not in the JSON. **Bedrock never computes the plan.**

```
CO2:   dC/dt    = G/V - a(t) * (C - C_out)
PM2.5: dC_in/dt = a(t) * P * C_out(t) - (a(t) + k + CADR_eff/V) * C_in + S/V
Heat:  C_a dTa/dt = H_vent (T_out - Ta) + H_am (Tm - Ta) + Q_heater + Q_people
       C_m dTm/dt = H_am (Ta - Tm) + H_mo (T_out - Tm)
```

Comfort is evaluated as PMV/PPD on operative temperature with [pythermalcomfort](https://pypi.org/project/pythermalcomfort/) (ISO 7730 / ASHRAE 55).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ARCHITECTURE -->
## Architecture

| Service | Job |
|---|---|
| EventBridge Scheduler | Hourly outdoor refresh, 9pm Tonight Plan, per-user wake-time Morning Plan |
| Lambda (Python, container image) | Planner (NumPy, SciPy, pythermalcomfort) |
| Lambda (small) | Data refresh, room parsing, API handlers |
| Step Functions | Refresh → plan → check material change → explain → notify, with a Wait for the "close the window" reminder |
| DynamoDB | Rooms, Outdoor forecasts (TTL), Plans (versioned), Events |
| SNS / SES | Notifications (email and browser push first, SMS optional) |
| Bedrock | Free-text room parsing and plan explanations from planner JSON only |
| API Gateway (HTTP API) | Front end to backend |
| Amplify Hosting | Next.js front end |
| CloudWatch, S3, Cognito | Logs and alarms, static assets and exports, optional auth |

```
EventBridge ─► Step Functions ─► refresh-outdoor (Open-Meteo) ─► DynamoDB
                    │
                    ├─► Planner Lambda ─► Plan (p10/p50/p90, Pareto, confidence)
                    ├─► Bedrock explainer (+ number validator)
                    └─► SNS / SES ─► You, before you get out of bed
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js 20+ and npm
  ```sh
  npm install npm@latest -g
  ```
* Python 3.12
* AWS account, AWS CLI configured, and AWS CDK
  ```sh
  npm install -g aws-cdk
  ```
* Bedrock model access requested in your region (do this first)

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/YOUR_ORG/aeroguard-v2.git
   cd aeroguard-v2
   ```
2. Planner (Python)
   ```sh
   cd planner
   python -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   pytest
   ```
3. Front end (Next.js, runs against the mock API first)
   ```sh
   cd web
   npm install
   npm run dev
   ```
4. Infrastructure (AWS CDK)
   ```sh
   cd infra
   npm install
   cdk bootstrap
   cdk deploy
   ```
5. Copy `.env.example` to `.env.local` and fill in your API URL.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE -->
## Usage

1. Describe your room in one sentence and confirm the parsed fields.
2. Set your wake time, comfort floor and tariff.
3. Read your Morning Plan, or open the dashboard for the 24-hour timeline.
4. Drag the priority slider on the trade-off chart to favour cost, clean air or balance.
5. Raise the comfort floor to 20 °C and watch the window slot shrink. Let outdoor data go stale and watch the plan turn cautious, with a visible reason.

Replay 30 days against baselines:

```sh
cd planner
python -m aeroguard.replay --days 30
```

> All health-related screens show *estimated* values only. AeroGuard is **not** medical advice.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- VALIDATION -->
## Validation

| Check | What it tells you |
|---|---|
| Analytic tests | CO₂ steady state and exponential decay; PM2.5 steady state `a·P·C_out / (a + k + CADR/V)`. Checks the code, not reality. |
| Literature benchmark | Danish bedroom figures (11 L/h, about 1 air change per hour gives under 800 ppm) and published mass-balance parameter sets. |
| Sensitivity analysis | Which parameters move the plan most. |
| 30-day simulated replay | Planner vs three baselines (never ventilate, open 10 minutes every morning, open when outdoor air is good). Labelled **simulation**. |
| Optional real check | One borrowed CO₂ monitor, open the window for a known time, compare the decay with the prediction. |

Only the real check compares against a real room. The rest test internal consistency and published ranges.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

- [x] Shared Room and Plan contract
- [ ] Physics model, plan search, Monte Carlo, Pareto front
- [ ] Front end on mock API
- [ ] CDK stack, Open-Meteo refresh, Step Functions, notifications
- [ ] Bedrock room parsing and validated explainer
- [ ] Validation panel and 30-day replay
- [ ] Station bias correction
- [ ] One-tap "I opened the window" feedback
- [ ] Second room and caregiver sharing

See the [open issues](https://github.com/YOUR_ORG/aeroguard-v2/issues) for the full list.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are what make the open source community such a great place to learn and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Note: the shared Room and Plan contract must not be changed by one person alone. Ask the team first.

### Top contributors

<div align="center">
  <a href="https://github.com/jarviss27">
    <img src="https://github.com/jarviss27.png?size=120" width="96" height="96" alt="jarviss27" style="border-radius:50%;" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/thecamouflagedgeek">
    <img src="https://github.com/thecamouflagedgeek.png?size=120" width="96" height="96" alt="thecamouflagedgeek" style="border-radius:50%;" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/Deon-codes">
    <img src="https://github.com/Deon-codes.png?size=120" width="96" height="96" alt="Deon-codes" style="border-radius:50%;" />
  </a>
</div>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.

**Data licenses:** weather and air-quality data from [Open-Meteo](https://open-meteo.com/) is licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and requires attribution to both Open-Meteo and CAMS (Copernicus Atmosphere Monitoring Service). Open-Meteo's free tier is for non-commercial use, so recheck its terms before any commercial use.

**Disclaimer:** AeroGuard provides estimates from a simplified model. It is not a medical device and does not give medical advice, diagnosis or infection-risk claims.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

| Team member | GitHub |
|---|---|
| jarviss27 | [@jarviss27](https://github.com/jarviss27) |
| thecamouflagedgeek | [@thecamouflagedgeek](https://github.com/thecamouflagedgeek) |
| Deon | [@Deon-codes](https://github.com/Deon-codes) |

Project Link: [https://github.com/YOUR_ORG/aeroguard-v2](https://github.com/YOUR_ORG/aeroguard-v2)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) and CAMS for air-quality and weather data
* [pythermalcomfort](https://pypi.org/project/pythermalcomfort/) for PMV and PPD
* [DTU: Bedroom ventilation and sleep quality](https://orbit.dtu.dk/en/publications/bedroom-ventilation-and-sleep-quality-2/)
* [CO₂ emission rate while sleeping](https://pubmed.ncbi.nlm.nih.gov/34337798/)
* [WHO Housing and Health Guidelines](https://www.ncbi.nlm.nih.gov/books/NBK535294/)
* [Mass-balance parameters (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10863606/table/T4)
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
* [Shields.io](https://shields.io) and [Img Shields](https://shields.io)
* Related tools we looked at: Open Your Windows, Aerzeit, Ventilate, AirForce

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/YOUR_ORG/aeroguard-v2.svg?style=for-the-badge
[contributors-url]: https://github.com/YOUR_ORG/aeroguard-v2/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/YOUR_ORG/aeroguard-v2.svg?style=for-the-badge
[forks-url]: https://github.com/YOUR_ORG/aeroguard-v2/network/members
[stars-shield]: https://img.shields.io/github/stars/YOUR_ORG/aeroguard-v2.svg?style=for-the-badge
[stars-url]: https://github.com/YOUR_ORG/aeroguard-v2/stargazers
[issues-shield]: https://img.shields.io/github/issues/YOUR_ORG/aeroguard-v2.svg?style=for-the-badge
[issues-url]: https://github.com/YOUR_ORG/aeroguard-v2/issues
[license-shield]: https://img.shields.io/github/license/YOUR_ORG/aeroguard-v2.svg?style=for-the-badge
[license-url]: https://github.com/YOUR_ORG/aeroguard-v2/blob/main/LICENSE
[hackathon-shield]: https://img.shields.io/badge/HACKATHON-PROJECT-ff6f61?style=for-the-badge
[repo-url]: https://github.com/YOUR_ORG/aeroguard-v2
[product-screenshot]: docs/images/screenshot.png
[Next.js]: https://img.shields.io/badge/next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white
[Next-url]: https://nextjs.org/
[React.js]: https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://reactjs.org/
[TypeScript]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Tailwind]: https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[Tailwind-url]: https://tailwindcss.com/
[Python]: https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white
[Python-url]: https://www.python.org/
[NumPy]: https://img.shields.io/badge/NumPy-013243?style=for-the-badge&logo=numpy&logoColor=white
[NumPy-url]: https://numpy.org/
[SciPy]: https://img.shields.io/badge/SciPy-8CAAE6?style=for-the-badge&logo=scipy&logoColor=white
[SciPy-url]: https://scipy.org/
[AWS]: https://img.shields.io/badge/AWS-232F3E?style=for-the-badge&logo=amazonwebservices&logoColor=white
[AWS-url]: https://aws.amazon.com/
[Bedrock]: https://img.shields.io/badge/Amazon_Bedrock-01A88D?style=for-the-badge&logo=amazonaws&logoColor=white
[Bedrock-url]: https://aws.amazon.com/bedrock/