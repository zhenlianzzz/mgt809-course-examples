# Lecture 11 · Portfolio Simulation Lab

Public lab: https://zhenlianzzz.github.io/mgt809-course-examples/lecture11-portfolio-lab/

Student entry: https://zhenlianzzz.github.io/mgt809-course-examples/lecture11-portfolio-lab/checkin.html

The lab originated as a static copy of the Lecture 11 Sites build at source commit `63cf8f116549e0c0dfcf9787f1b4472b960bb7d7`, with a relative Course home link and the usual attendance entry page. R and Solver run in the browser. R uses webR in PostMessage mode, so GitHub Pages does not need cross-origin-isolation response headers.

The check-in page reuses the existing Google Apps Script attendance service with `lecture=11&date=2026-12-10`. The static site does not collect or store attendance records. The direct form link remains available if embedding fails; continuing to the lab is not proof of attendance.

Only the student-facing build and downloads are published. Instructor printouts and the slide deck remain outside this repository. Future content changes should be copied from the Lecture 11 source and reviewed before publication.

The Solver starts with an editable $10,000 budget and dollar investments. Each amount is divided by the total budget to obtain its R weight. Results show dollars and budget shares, and the R result export preserves both. Allocation inputs cannot exceed the budget; uninvested cash earns 0%. Return thresholds remain 12% and -10% of the whole budget.
