# Sharing a world

You can send a `.interastra` file and its credits directly to another pilot. They can install it in **Worlds → Choose package**. No GitHub account is needed to fly it. Keep the full project for your own edits.

## Submit to the public gallery

1. Test the packaged file in a fresh browser profile. Check the title screen, cockpit, exterior, chart and at least one flight when the system has a second destination.
2. Remove personal material and secrets. Review every image, byline, reference and license. Make sure you can grant permission for public distribution. Choose a stable ID and increase the version for revisions.
3. [Open a world submission](https://github.com/vincentvito/interastra/issues/new?template=world.yml). Link to the exact public package and include its SHA-256, credit, license, sources and a suggested first flight. Issues are public. Do not post private drafts or access tokens.

A maintainer checks the package, evidence, rights, original ID and flight. Approval is manual. A submission does not publish a world or give the creator write access. The initial gallery is curated and space is limited.

## Maintainer checklist

- Retrieve the specific package as data and compare its checksum. Never run a creator-supplied installer or script. Inspect with a trusted copy of Creator and review warnings and all claims of authorship.
- Check the license, scientific labels, names and sources. Resolve conflicting IDs with the original creator. Test a clean install and, for revisions, check replacement and save behaviour.
- For accepted entries, add the versioned package in `public/worlds/`, a credited in-game JPEG in `public/views/` and its matching record in `src/catalogue.json`. Record the actual file size, archive hash and validated content digest. Add appropriate credits. Never include project histories or private messages.
- Run `npm test` and `npm run build`. Review the gallery and flight in the production preview. Submit a pull request. Deploy the reviewed build separately after merge.

## Code and bug reports

Use a focused pull request for code changes. Include test results and mention any change to the saved-flight or world format. For bugs, give the browser, device, package version, steps and expected behaviour. Omit private saves and personal data.
