# Figure digitizers

One script per digitized figure, named `<citekey>_<figure>.py`. Each record's `digitization.tool` names
the method, and the script here reproduces the points from the stated page of the PDF whose SHA-256 is
in `digitization.pdf_sha256`. The PDFs are not in git. Fetch the same version, check the hash, then run:

```bash
# Crowley 2023 Fig. 1(d): render page 2 at 600 dpi, crop the panel, digitize
pdftoppm -f 2 -l 2 -r 600 -x 3750 -y 1380 -W 900 -H 870 -png crowley_vor.pdf f1d
python -I scripts/digitize/crowley2023disentangling_fig1d.py f1d-02.png

# Somoroff 2021 Fig. 2(a): extract the embedded figure raster from page 2, digitize
pdfimages -f 2 -l 2 -j somoroff_arxiv_v1.pdf fig
python -I scripts/digitize/somoroff2021millisecond_fig2a.py fig-000.jpg

# Crowley 2023 Fig. 3(b): read the vector drawing of page 5 (no rendering, exact marker centres)
mutool trace crowley_vor.pdf 5 > p5.xml
python -I scripts/digitize/crowley2023disentangling_fig3b.py p5.xml
```

**General vector digitizer.** `vecplot.py paper.pdf PAGE --bbox x0,y0,x1,y1` finds every marker and calibrates both
axes from the tick labels, with no image reading. It prints the calibration residual and the series, writes a CSV and an
SVG overlay for review, and with `--emit` writes `data/series/<key>/S<n>.csv` plus the YAML to paste. Use the per-figure
scripts below as models for awkward figures.

**Check for vector graphics first.** When `pdfimages -list` shows no raster image for the plot, the
markers are paths and their centres can be computed exactly from the drawing, as in the Fig. 3(b)
script. Pixel digitizing is the fallback for raster figures.

The pixel digitizers need numpy and Pillow (the vector one needs only the standard library), which are not in `requirements.txt` because validation and the build do
not use them. **A digitized series is reviewed by comparing an overlay of the points with the figure,
so attach the overlay to the pull request.**
