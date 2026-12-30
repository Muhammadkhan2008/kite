---
name: data-analysis
description: Answer a question from a CSV, Excel or database file with numbers and a chart.
icon: insert_chartpollassessment
words: csv, excel, data analysis, chart
---

1. What is the question and what will be decided with it? Look at the data first: csv_look, number of rows, kinds of columns, time span, empty and strange values, doubles.
2. Work in a script (pandas), not by hand, and never change the original file. Say what was left out and how many rows that were.
3. Clean on purpose: dates with their time zone, numbers with commas, names written in two ways.
4. Give the answer with its size and its limits: from how many rows, average and median when they differ, compared with what. A connection is not a cause.
5. Chart: bars to compare, a line for time, points for a relation. Bars start at zero. Title says the finding, axes have units. No 3D, no pie with more than 4 parts. Save as PNG with a readable size and look at it.
6. Check one number by hand in another way. Finish with the answer in one sentence, then how, then what is uncertain.
