# SkyShades renderer comparison

The port uses the raw WebGL2 draw engine from SkyShadesSite's `src/sf-engine.js`, the room panorama, prefilter, spherical harmonics lighting, material texture uploads, shadow pass, temporal resolve, and idle convergence. The garment adapter supplies millimeter draw lists, camera matrices and indexed mesh buffers. The separate SkyShades stage uses Three.js as a scene carrier. WFUniform instead decodes its Studio GLBs using Meshopt and computes poses and transforms directly.

The garment profile omits the product configurator's glass, LED, lens, bloom and depth-of-field effects. The image below shows the same uploaded coat, head pose, materials, ribbon geometry, camera, clipping planes and viewport. The baseline reproduces the previous hemisphere and directional light setup. The SkyShades view uses its prefiltered room. The new view opens up shadow detail on the lower lapels and renders a lighter face. The flatter baseline shows stronger contrast in the pocket seams. Generated diffuse maps and physical fit limit the realism of both.

![Same-scene comparison](renderers.jpg)

## Timing

On the Windows RTX 3090, moving-frame median time was **0.7 ms for the previous renderer and 1.2 ms for SkyShades**. The respective 95th percentiles were **1.7 and 2.1 ms**. These are results of one desktop run. Its spread is larger than the difference between the medians. Apple GPU performance, first-use shader compilation cost, thermal throttling and sustainable frame rate still require iPhone testing.

`node comparison/benchmark.cjs` uses Chrome, a 675 × 680 drawing buffer and one shared copy of the corrected male Class A scene data. Each renderer draws 150 measured frames in three batches, with ten warm-up frames per batch, the same orbital path, alternating run order and GPU readback synchronization. The measurement spans draw submission through synchronous pixel readback. It excludes browser composition, input latency and asset downloads. The baseline uses the original grid and light setup. The port includes its floor, shadow and resolve passes. [Raw timing and renderer identification](timing.json)

## iOS verification

The port runs in the Capacitor WKWebView target and requires WebGL2 and renderable float color targets. On a physical iPhone, collect cold model-ready time, moving-frame percentiles, peak memory at the second uniform switch, and idle GPU activity. Compare the shirt pocket edge and ribbon stripes at the rack close-up and inspect the neck, wrists and cap from both profiles. The Windows tests cover the shared web application and asset packaging.


On Windows WebKit 27.2 with an iPhone 13 viewport, three fresh-context runs reached the male Class A model in 4.06 to 7.05 seconds for the baseline and 1.51 to 6.92 seconds for the port. Both shared the OS cache. The ranges overlap. [Startup samples](startup.json)
