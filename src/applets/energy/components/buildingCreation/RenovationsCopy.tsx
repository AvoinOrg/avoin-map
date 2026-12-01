import TText from '#/components/common/TText'

export const RenovationsCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`renovations.${name}`} />
)
