# Army organizational insignia

WFUniform keeps two distinct things for each heraldic design: a source that identifies the design and the artwork used to display it. The Army can publish multiple designs for a unit and multiple illustrations for one design. An organization may have a coat of arms without an authorized metal device. Current wear also depends on the Soldier, garment and affiliation.

## Catalogs

| File | What it contains |
| --- | --- |
| [Official unit directory](../public/heraldry/units.json) | All 3,771 linked leaf categories in the fetched TIOH Army organizational insignia tree, including entries without identified wearable artwork. Each record retains its official category ID, group path and source URL. |
| [Artwork catalog](../public/heraldry/catalog.json) | Identified local designs, live TIOH items, archived official items and secondary artwork references. Artwork and reference counts are available in the [coverage report](coverage.json). Multiple source images can depict one design. |
| [Army source documents](../public/heraldry/army-documents.json) | All 1,324 document links from the Army FOIA Military Insignia reading-room category. Subject, issuing office, source dates, explicit type labels and rescission documents remain indexed. |
| [Branch coverage](branch-coverage.json) | All 42 official branch entries examined together. Twenty have an image explicitly labeled as regimental insignia. The other entries remain identified for research, including branches where Soldiers affiliate with an individual regiment. |
| [Supplier coverage](supplier-coverage.json) | Two paginated USAMM collections with product counts and excluded colorways or item types. These sources identify product photographs. |
| [Commons coverage](commons-coverage.json) | The two category roots, all traversed categories, exclusions, missing metadata and duplicate-hash counts. Artwork metadata retains source page, original image URL, credit and license fields. |
| [Unit cross-reference](../public/heraldry/unit-references.json) | Each linked category distinguishes catalog items, citations to TIOH, and matches by normalized unit name. |
| [Leaf inspection status](../public/heraldry/leaf-status.json) | Per-category progress. An inspected category lists its original source item IDs and other headings, including coats of arms. Pending and failed reads have explicit states. |
| [Artwork citing TIOH](../public/heraldry/attributed-art.json) | Secondary source records grouped by the numeric TIOH identifier they cite. |
| [Offline reference photos](prepared-reference-art.json) | Source photo and official item links, input SHA-256, crop boxes and transparent WebP images. Name and type match. The exact design revision awaits review. |

The official directory covers organizational heraldry. Its inclusion of a unit establishes that the unit has a directory entry. The item-level crawl opens the unit's own page to classify each device. The coverage report distinguishes pending leaves from errors and records successful leaves even when they contain only a coat of arms or another excluded item. A linked historical or rescinded design may remain in these sources. Current authorization to wear any item requires the applicable regulation and entitlement.

The public Army FOIA subject headings identify 373 documents explicitly naming a DUI, RDI or SSI. A single document can cover multiple items or relate to an older version. The catalog does not promote a memo, line drawing or coat of arms into a wearable patch solely because of an associated unit name. [Official Army reading room](https://foia.army.mil/Home/publicRecords/87)

## Source and geometry fields

- `kind` is DUI, RDI or SSI. RDI is a wear role as well as a category label. A regiment can wear its DUI as its RDI. The importer retains the source's type and records the affiliation category separately when available. A generic “crest” label cannot identify an RDI.
- `sourceUrl` identifies the catalog page, official approval or attributed reference. Live pages containing several types carry the category ID and item section. `id` uses the numeric TIOH HeraldryId where published. For a multi-item page exposing only a TIOH artwork ID, the stable fallback is `tioh-art-<image ID>`. Where neither appears, the ID is based on the published category and section. It can be reconciled later when an official ID becomes available.
- `artPageUrl`, `imageUrl`, `artSourceUrl`, `artist`, `license` and `licenseUrl` retain available artwork provenance. A source image may require a network connection. Each local cutout has a `localImage`. The matched 41st Infantry Brigade pair has an additional `oppositeImage`. Its two versions preserve the pictured heraldic orientation.
- A `design-identified` record has locally prepared artwork checked against an Army or TIOH source. An `official-catalog` record identifies an item explicitly listed by TIOH. A `reference-only` record is a discovery candidate from a supplier or Commons. The catalog deliberately keeps these levels visible. Digital design identification and authorization for an individual Soldier are separate decisions.
- Physical dimensions use millimeters. Explicit dimensions extracted from a TIOH blazon retain their matched source text when available. Automated dimensions should be checked against the original overall outline or drawing before calibration. If one axis is known, the other can be derived from a tightly cropped, front-facing reference as an approximation. Image pixel counts describe the supplied art. They are never a substitute for hardware measurements.
- The reference art is surface-attached. Preserve its orientation on the garment as the camera rotates. Draw the SSI in the sleeve tangent plane. Rigid metal devices need an attachment plane, pin positions and backing depth if the viewer must show a physically accurate side profile. A flat image supplies only the face. The app should not turn the artwork to face the camera during orbit.

## Drawable examples

The 1st Cavalry Division SSI follows the leftmost, approved digital depiction on page 25 of the division's Yellow Book. Page 23 specifies an overall height of 5¼ inches, or 133.35 mm. The local SVG follows the outline of that depiction. The original extracted PNG remains next to it. [1st Cavalry Division Yellow Book](https://api.army.mil/e2/c/downloads/2023/10/25/4d641a1e/1st-cavalry-division-yellow-book.pdf)

The 41st Infantry Brigade Combat Team DUI is a matched pair. Its overall height is 1⅛ inches, or 28.575 mm. The two transparent cutouts isolate the front views from the same pair photograph. [TIOH item 6500](https://tioh.army.mil/catalog/heraldry.aspx?categoryid=3668&grp=2&heraldryid=6500&menu=uniformed+services&ps=24) · [Reference photograph](https://www.usamm.com/products/41st-infantry-brigade-combat-team-unit-crest)

The Army Medical Department RDI uses the rooster, staff and silver scroll bearing *Experientia et Progressus*. The 2014 design replaced the 1986 insignia. The authorization specifies an overall height of 1½ inches, or 38.1 mm. [AMEDD heraldic history](https://achh.army.mil/regiment/heraldic-distinct/) · [TIOH authorization, paragraph 2](https://foia.army.mil/Home/DocContent/7500)

The other 15 local regimental fronts use supplier photos matched to explicitly labeled regimental designs in the TIOH branch catalog. Each retains its own primary source, art source and any documented dimensions. The matte removes connected studio background pixels and preserves enclosed areas of white enamel. Untested low-resolution drawings stay available as references. A better crop or an accurate vector trace should preserve the original silhouette, motto, tinctures and handedness. [TIOH branch designs](https://tioh.army.mil/Catalog/HeraldryMulti.aspx?CategoryId=9362&grp=2&menu=Uniformed%20Services)

## Maintenance

`harvest.py` runs a finite inventory pass, retries failed leaves, and expands pages that need separate item descriptions. The last run state lives in [run.json](run.json). Each incremental export incorporates the other sources and preserves the unit directory. `reference_art.py` can run again after new items are indexed. It reuses completed artwork, keeps separate fronts when a pair can be segmented, and records ambiguous or failed photographs for review.

`tioh_directory.py` extracts the complete tree. `branches.py` and `foia.py` rebuild their catalogs in bulk. `tioh_items.py` follows published leaf URLs, checkpointing each successful response and failure separately in SQLite. `--retry-errors` retries unresolved leaves and `--details` resolves grid items to their descriptions. The reader transport is paced to approximately 19 requests per minute. Direct origin access can be selected on a network with working TLS to TIOH. `supplier.py` and `index_commons.py` inventory the two secondary sources. `build_reviewed.py` prepares the local transparent artwork. `publish.py` merges the checkpoints and writes an atomic catalog snapshot.

The image source and artwork rights fields follow each record. The examples using supplier photographs are for this personal viewer. Permissions for redistribution in a public application would need to be checked with the relevant source. [The Institute of Heraldry](https://tioh.army.mil/)

