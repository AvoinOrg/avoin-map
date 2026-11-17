import TText from '#/components/common/TText'

export const UtilitiesCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`utilities.${name}`} />
)
