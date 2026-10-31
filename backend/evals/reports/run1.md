# GEO retrieval eval: run1

56 labelled questions (40 answerable, 16 with no answer in the corpus). Machine: CPU laptop, Ollama local, onnxruntime CPU. Date 2026-11-01.

| config | doc recall@5 | doc MRR@10 | doc nDCG@10 | chunk hit@5 | chunk MRR@10 | chunk nDCG@10 | AUC | no-ans precision | no-ans recall | false refusals | ms mean | ms p95 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 0.758 | 0.691 | 0.693 | 0.725 | 0.594 | 0.444 | 0.644 | 68% | 81% | 15% | 171 | 105 |
| lex | 0.708 | 0.603 | 0.618 | 0.650 | 0.566 | 0.449 | 0.940 | 86% | 38% | 2% | 23 | 30 |
| lex_rw | 0.875 | 0.686 | 0.718 | 0.725 | 0.570 | 0.430 | 0.898 | 71% | 31% | 5% | 30 | 53 |
| dense_nomic | 0.646 | 0.562 | 0.565 | 0.600 | 0.483 | 0.318 | 0.739 | 81% | 81% | 8% | 96 | 114 |
| hybrid_nomic | 0.708 | 0.642 | 0.644 | 0.725 | 0.593 | 0.441 | 0.739 | 86% | 38% | 2% | 95 | 119 |
| dense_bge | 0.954 | 0.846 | 0.860 | 0.850 | 0.775 | 0.593 | 0.938 | 81% | 81% | 8% | 131 | 152 |
| hybrid_bge | 0.904 | 0.749 | 0.785 | 0.775 | 0.653 | 0.540 | 0.938 | 86% | 38% | 2% | 128 | 153 |
| hybrid_bge_rw | 0.917 | 0.823 | 0.834 | 0.925 | 0.757 | 0.619 | 0.938 | 83% | 31% | 2% | 134 | 158 |
| hybrid_bge_rr | 0.912 | 0.820 | 0.834 | 0.850 | 0.760 | 0.589 | 0.941 | 92% | 75% | 2% | 1829 | 2502 |
| hybrid_bge_rw_rr | 0.917 | 0.860 | 0.865 | 0.850 | 0.786 | 0.628 | 0.942 | 92% | 75% | 2% | 1855 | 2715 |
| hybrid_nomic_rw_rr | 0.858 | 0.785 | 0.790 | 0.825 | 0.689 | 0.516 | 0.967 | 88% | 88% | 5% | 1657 | 2105 |
| hybrid_bge_rw_rrjina | 0.917 | 0.858 | 0.856 | 0.850 | 0.743 | 0.635 | 0.973 | 100% | 25% | 0% | 4845 | 6449 |

No-answer columns use the retrieval verdict only. With the keyword gate in front (as in the service):

| config | no-ans precision | no-ans recall | false refusals |
|---|---|---|---|
| baseline | 70% | 88% | 15% |
| lex | 91% | 62% | 2% |
| lex_rw | 82% | 56% | 5% |
| dense_nomic | 81% | 81% | 8% |
| hybrid_nomic | 91% | 62% | 2% |
| dense_bge | 81% | 81% | 8% |
| hybrid_bge | 91% | 62% | 2% |
| hybrid_bge_rw | 90% | 56% | 2% |
| hybrid_bge_rr | 93% | 81% | 2% |
| hybrid_bge_rw_rr | 93% | 81% | 2% |
| hybrid_nomic_rw_rr | 88% | 88% | 5% |
| hybrid_bge_rw_rrjina | 100% | 56% | 0% |

## By category (doc recall@5 / doc MRR@10 / chunk hit@5; no-answer rows: share of questions with a no-evidence verdict)

| config | ecology | farming | no_answer | off_topic | variant |
|---|---|---|---|---|---|
| baseline | 0.286 / 0.306 / 0.286 | 0.842 / 0.700 / 0.800 | 67% (with gate 67%) | 90% (with gate 100%) | 0.885 / 0.885 / 0.846 |
| lex | 0.286 / 0.286 / 0.286 | 0.767 / 0.662 / 0.750 | 33% (with gate 33%) | 40% (with gate 80%) | 0.846 / 0.682 / 0.692 |
| lex_rw | 0.857 / 0.414 / 0.429 | 0.900 / 0.702 / 0.800 | 33% (with gate 33%) | 30% (with gate 70%) | 0.846 / 0.808 / 0.769 |
| dense_nomic | 0.286 / 0.286 / 0.286 | 0.692 / 0.575 / 0.650 | 50% (with gate 50%) | 100% (with gate 100%) | 0.769 / 0.692 / 0.692 |
| hybrid_nomic | 0.286 / 0.286 / 0.286 | 0.767 / 0.742 / 0.800 | 33% (with gate 33%) | 40% (with gate 80%) | 0.846 / 0.682 / 0.846 |
| dense_bge | 1.000 / 0.762 / 0.857 | 0.933 / 0.833 / 0.800 | 50% (with gate 50%) | 100% (with gate 100%) | 0.962 / 0.910 / 0.923 |
| hybrid_bge | 0.857 / 0.548 / 0.714 | 0.908 / 0.759 / 0.750 | 33% (with gate 33%) | 40% (with gate 80%) | 0.923 / 0.842 / 0.846 |
| hybrid_bge_rw | 0.857 / 0.643 / 0.857 | 0.933 / 0.833 / 0.950 | 33% (with gate 33%) | 30% (with gate 70%) | 0.923 / 0.904 / 0.923 |
| hybrid_bge_rr | 0.857 / 0.691 / 0.857 | 0.925 / 0.848 / 0.850 | 67% (with gate 67%) | 80% (with gate 90%) | 0.923 / 0.849 / 0.846 |
| hybrid_bge_rw_rr | 0.857 / 0.762 / 0.857 | 0.933 / 0.867 / 0.850 | 67% (with gate 67%) | 80% (with gate 90%) | 0.923 / 0.904 / 0.846 |
| hybrid_nomic_rw_rr | 0.714 / 0.571 / 0.571 | 0.917 / 0.833 / 0.900 | 83% (with gate 83%) | 90% (with gate 90%) | 0.846 / 0.827 / 0.846 |
| hybrid_bge_rw_rrjina | 0.857 / 0.691 / 0.857 | 0.933 / 0.900 / 0.850 | 0% (with gate 17%) | 40% (with gate 80%) | 0.923 / 0.885 / 0.846 |
