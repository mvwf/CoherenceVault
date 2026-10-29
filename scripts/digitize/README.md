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
```

They need numpy and Pillow, which are not in `requirements.txt` because validation and the build do
not use them. **A digitized series is reviewed by comparing an overlay of the points with the figure,
so attach the overlay to the pull request.**
