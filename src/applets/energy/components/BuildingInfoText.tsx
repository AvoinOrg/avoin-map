import React from 'react'

import TText from '#/components/common/TText'
import type { EnergymapBuildingInfoText } from 'applets/energy/common/buildingInfo'

export const BuildingInfoText = ({
  text,
}: {
  text: EnergymapBuildingInfoText
}) => {
  if (text.type === 'plain') {
    return <>{text.text}</>
  }

  if (text.type === 'translation') {
    return (
      <TText keyName={text.keyName} ns="energiakartta" params={text.params} />
    )
  }

  return (
    <>
      {text.parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 ? text.separator : null}
          <BuildingInfoText text={part} />
        </React.Fragment>
      ))}
    </>
  )
}
