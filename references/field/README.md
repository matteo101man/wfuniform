# APFU and OCP garment assets

The Army Uniforms and Grooming Guide supplied the APFU and standard ACU reference photographs. The I Corps Blue Book, printed page 10, supplies the Level III fleece illustration. The source URLs are recorded in [sources.json](sources.json). Running shoes and socks use representative unbranded designs.

The built-in image generator used the Army reference contact sheet to produce a separate front-facing ghost-mannequin photograph of each component, on a neutral background. The fleece used the Level III photograph separately. Input images used by Tripo are named after their corresponding model. Each sibling task JSON records the personal Studio image-to-model task. All 14 components use Tripo HD v3.0, textured triangle output with an 8,000-face target. Shoes, gloves and socks use one source mesh mirrored for the opposite side.

| Model | Subject and prompt details |
| --- | --- |
| pt-shirt | Black short-sleeve APFU crew neck with gold ARMY at chest |
| pt-long | Matching long-sleeve shirt, arms slightly out |
| pt-shorts | Loose black running shorts with gold lettering on the left hem |
| pt-pants | Black full-length warm-up pants with gold Army mark |
| pt-jacket | Closed black zip jacket with gold chest chevron continuing onto the sleeves |
| pt-cap | Soft black fleece watch cap, close stitching |
| pt-glove | Single black full-finger athletic glove, fingers down |
| pt-sock | Single black low crew sock, worn shape |
| pt-shoe | Neutral black mesh running shoe, black laces, three-quarter view |
| ocp-coat | Standard OCP ACU blouse, fold-down collar, slanted chest pockets, sleeve pockets and blank attachment fields |
| ocp-pants | OCP cargo trousers with bloused hems |
| ocp-fleece | Closed coyote Level III high-loft fleece, stand collar, reinforcing panels, blank chest fields |
| ocp-cap | Flat-crowned OCP patrol cap with short curved brim |
| ocp-boot | Single coyote brown suede lace-up combat boot, oblique front view |

The renderer fits each mesh to the selected mannequin. These are nominal display fits. Occluded tops and shorts remain equipped and reappear when the covering layer is removed. The short-sleeve shirt texture was corrected for duplicated lettering projected onto the back. The OCP material and small woven or printed marks are visual approximations.

The PT belt uses a waist loop with the shirt and a right-shoulder-to-left-hip loop with the jacket. It can be turned off independently. This routing follows the 1st Theater Sustainment Command Standards Playbook, page 25. [Unit guidance](https://www.1tsc.army.mil/portals/35/documents/Standards%20PlayBook%20March%202019.pdf)

The OCP blouse uses profile surname and grade, a U.S. Army tape, a reverse flag, and the assigned sleeve insignia when artwork is available. The sleeve rendering converts the identified heraldic design to field colors and may differ from issued embroidery. Profile grade and surname also appear on the front and back of the patrol cap respectively. The tan crew neck is an insert in the blouse opening. [Army uniform guide](https://www.army.mil/uniforms/)
