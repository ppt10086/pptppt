# Notice and attribution

glasswork is an original implementation. No source was copied verbatim from any
of the projects below. It does, however, stand on techniques those projects
worked out first, and several of its design decisions came directly from
reading them. They are all MIT licensed, and this file exists so that credit
travels with the code rather than being lost the first time someone vendors a
single `.frag` file into their app.

If you use glasswork, you are not required to reproduce this file. Please do
anyway.

## Techniques and where they came from

**Inigo Quilez**
The rounded rectangle signed distance function and the polynomial smooth
minimum used to blend shapes into a single field. These are the foundation the
whole surface is built on. Published at <https://iquilezles.org/articles/>.

**liquid_glass_renderer** (MIT, Tim Lehmann)
<https://github.com/timcreatedit/liquid_glass_renderer>
The bevel height profile, deriving a 3D surface normal from the gradient of the
distance field, the rational rim falloff, tinting the specular highlight by the
background rather than by a fixed light colour, and the multiply-then-screen
tint model.

**oc_liquid_glass** (MIT, Arnold Buchmueller)
<https://github.com/ArnoldBuchmueller/oc_liquid_glass>
Packing shape descriptions into screen space uniforms, the group bounds early
out that keeps the full screen pass cheap outside the glass, and the platform
view alpha guard.

**liquid_glass_easy** (MIT, Ahmed Gamil)
<https://github.com/ahmeedgamil/liquid-glass-easy>
The bounded Snell displacement, masking the rim by the height profile, and
compositing the rim as a mix rather than an additive term.

## What is original here

The two channel distance field, where body shapes and lens shapes contribute to
separate fields so a lens can sit inside a body and still refract it. This is
what lets a selection capsule live inside a navigation bar, swell under a
finger, and read as one continuous piece of glass rather than two stacked
objects.

Also original: the cross target port itself. The core is written once and
compiled to GLSL ES 320 for Flutter, GLSL ES 300 for WebGL2, and SkSL for
React Native Skia, with a shared uniform contract so the same scene description
drives all three.

## Full upstream licenses

Each of the three projects above is MIT. Their copyright notices:

    Copyright (c) 2025 Tim Lehmann          (liquid_glass_renderer)
    Copyright (c) 2025 Arnold Buchmueller   (oc_liquid_glass)
    Copyright (c) 2025 Ahmed Gamil          (liquid_glass_easy)

    Permission is hereby granted, free of charge, to any person obtaining a
    copy of this software and associated documentation files (the "Software"),
    to deal in the Software without restriction, including without limitation
    the rights to use, copy, modify, merge, publish, distribute, sublicense,
    and/or sell copies of the Software, and to permit persons to whom the
    Software is furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in
    all copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
    FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
    DEALINGS IN THE SOFTWARE.
