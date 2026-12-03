'use strict'

// Historical tags have no book outline. Export only versions that explicitly
// declare it, so old releases do not acquire invented books or broken links.
function selectBookVersions (components) {
  return components.flatMap((component) => component.versions.filter((version) => {
    const origin = version.nav?.origin ?? [...(version.origins ?? [])].find((source) => source.descriptor?.ext?.assembler)
    const configured = origin?.descriptor?.ext?.assembler
    const profiles = Array.isArray(configured) ? configured : [configured]
    return profiles.some((profile) => profile?.profile === 'tutorial-books')
  }))
}

module.exports.selectBookVersions = selectBookVersions
module.exports.register = function ({ config }) {
  // Reuse the installed PDF extension's public registration and native
  // assembler profiles; it resolves includes, images and in-book references.
  this.require('@antora/pdf-extension').register.call(this, { config }, {
    componentVersionFilter: selectBookVersions,
  })
}
