# Third-party notices

## Microsoft FreeHand

Portions of this project derive from [Microsoft FreeHand](https://github.com/microsoft/FreeHand),
copyright Microsoft Corporation, used under the MIT licence.

- `src/space/containment.ts` is a port of FreeHand's `src/freehand/safepath.py`
  (`check_within`), rewritten in TypeScript. The behaviour it preserves — taking a path
  apart from a trusted root one name at a time and following no symlink or reparse point
  on the way — is FreeHand's.

FreeHand's licence:

    MIT License

    Copyright (c) Microsoft Corporation.

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

## `src/preview/`

`composePolicy` in `src/preview/csp.ts`, and the grant-per-mount structure of
`src/preview/server.ts`, derive from `html_preview.py` in Microsoft FreeHand
(<https://github.com/microsoft/FreeHand>), MIT licensed. The policy structure — declared
domains plus a floor of `'none'`, and a check that a declared domain cannot end the directive
it lands in — is FreeHand's, ported as it stands.
