# GEO retrieval eval: run3

56 labelled questions (40 answerable, 16 with no answer in the corpus). Machine: CPU laptop, Ollama local, onnxruntime CPU. Date 2026-11-01.

| config | doc recall@5 | doc MRR@10 | doc nDCG@10 | chunk hit@5 | chunk MRR@10 | chunk nDCG@10 | AUC | no-ans precision | no-ans recall | false refusals | ms mean | ms p95 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| best | 0.954 | 0.850 | 0.860 | 0.900 | 0.773 | 0.646 | 0.948 | 92% | 69% | 2% | 1072 | 1321 |
| best_llm | 0.963 | 0.875 | 0.885 | 0.875 | 0.801 | 0.653 | 0.945 | 91% | 62% | 2% | 7267 | 10098 |

No-answer columns use the retrieval verdict only. With the keyword gate in front (as in the service):

| config | no-ans precision | no-ans recall | false refusals |
|---|---|---|---|
| best | 92% | 75% | 2% |
| best_llm | 92% | 69% | 2% |

## By category (doc recall@5 / doc MRR@10 / chunk hit@5; no-answer rows: share of questions with a no-evidence verdict)

| config | ecology | farming | no_answer | off_topic | variant |
|---|---|---|---|---|---|
| best | 1.000 / 0.809 / 0.857 | 0.933 / 0.842 / 0.900 | 50% (with gate 50%) | 80% (with gate 90%) | 0.962 / 0.885 / 0.923 |
| best_llm | 1.000 / 0.738 / 0.857 | 0.950 / 0.925 / 0.850 | 33% (with gate 33%) | 80% (with gate 90%) | 0.962 / 0.872 / 0.923 |
