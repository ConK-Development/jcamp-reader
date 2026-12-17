# Notices

## Licence

jcamp-reader is MIT licensed (see LICENSE). It has no runtime dependencies.

## Provenance

The reader is written from the JCAMP-DX behaviour described in the project plan. No code is copied from
jcampconverter 11 or later (CC-BY-NC-SA-4.0) or from any GPL, LGPL, AGPL or CeCILL source. The MIT Python
`jcamp` package (https://github.com/nzhagen/jcamp) may be read as a reference; any closely adapted code keeps its
MIT notice in a comment.

`jcampconverter` 10.0.2 (MIT) is a development dependency for the differential test only. It is never a runtime
dependency and is not shipped in `dist/`.

## Test data

All committed test files are invented by this project and built inside the tests. The IUPAC JCAMP-DX test files
carry no licence, so they are never committed to this repository. An opt-in local corpus test reads a directory
named by the `JCAMP_CORPUS_DIR` environment variable and is skipped when it is unset.
