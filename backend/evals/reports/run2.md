# GEO retrieval eval: run2

56 labelled questions (40 answerable, 16 with no answer in the corpus). Machine: CPU laptop, Ollama local, onnxruntime CPU. Date 2026-11-01.

| config | doc recall@5 | doc MRR@10 | doc nDCG@10 | chunk hit@5 | chunk MRR@10 | chunk nDCG@10 | AUC | no-ans precision | no-ans recall | false refusals | ms mean | ms p95 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hybrid_bge_rw_lw05 | 0.954 | 0.842 | 0.857 | 0.925 | 0.749 | 0.634 | 0.938 | 80% | 75% | 8% | 138 | 160 |
| hybrid_bge_rw_lw05_rr | 0.954 | 0.883 | 0.885 | 0.875 | 0.786 | 0.610 | 0.947 | 91% | 62% | 2% | 1781 | 2449 |
| hybrid_bge_rw_rr12 | 0.917 | 0.860 | 0.860 | 0.875 | 0.788 | 0.654 | 0.934 | 92% | 75% | 2% | 1036 | 1133 |
| hybrid_bge_rw_lw05_rr12 | 0.954 | 0.850 | 0.860 | 0.900 | 0.773 | 0.646 | 0.948 | 92% | 69% | 2% | 1027 | 1117 |

No-answer columns use the retrieval verdict only. With the keyword gate in front (as in the service):

| config | no-ans precision | no-ans recall | false refusals |
|---|---|---|---|
| hybrid_bge_rw_lw05 | 80% | 75% | 8% |
| hybrid_bge_rw_lw05_rr | 92% | 69% | 2% |
| hybrid_bge_rw_rr12 | 93% | 81% | 2% |
| hybrid_bge_rw_lw05_rr12 | 92% | 75% | 2% |

## By category (doc recall@5 / doc MRR@10 / chunk hit@5; no-answer rows: share of questions with a no-evidence verdict)

| config | ecology | farming | no_answer | off_topic | variant |
|---|---|---|---|---|---|
| hybrid_bge_rw_lw05 | 1.000 / 0.691 / 0.857 | 0.933 / 0.850 / 0.950 | 50% (with gate 50%) | 90% (with gate 90%) | 0.962 / 0.910 / 0.923 |
| hybrid_bge_rw_lw05_rr | 1.000 / 0.809 / 0.857 | 0.933 / 0.917 / 0.850 | 33% (with gate 33%) | 80% (with gate 90%) | 0.962 / 0.872 / 0.923 |
| hybrid_bge_rw_rr12 | 0.857 / 0.786 / 0.857 | 0.933 / 0.892 / 0.900 | 67% (with gate 67%) | 80% (with gate 90%) | 0.923 / 0.853 / 0.846 |
| hybrid_bge_rw_lw05_rr12 | 1.000 / 0.809 / 0.857 | 0.933 / 0.842 / 0.900 | 50% (with gate 50%) | 80% (with gate 90%) | 0.962 / 0.885 / 0.923 |
