import React from 'react'
import { useTranslate } from '@tolgee/react'

import { IconButton } from '#/components/common/Button'
import { OnboardingPanel } from '#/components/common/Onboarding/OnboardingPanel'
import TText from '#/components/common/TText'
import { InfoCircle } from '#/components/icons'
import { useAppletStore } from 'applets/energy/state/appletStore'
import { ENERGYMAP_BUILDING_POLYGONS_LAYER_MIN_ZOOM } from 'applets/energy/layers/buildingSource'
import { useEnergyStandaloneHelp } from './EnergyHomeHelp'

const EnergyBuildingZoomHelp = ({
  anchor,
}: {
  anchor: HTMLButtonElement | null
}) => {
  const { t } = useTranslate('energiakartta')
  const zoom = useAppletStore((state) => state.areaZoom)
  const [trigger, setTrigger] = React.useState<HTMLButtonElement | null>(null)
  const help = useEnergyStandaloneHelp('zoom')
  const eligible = zoom < ENERGYMAP_BUILDING_POLYGONS_LAYER_MIN_ZOOM

  React.useEffect(() => {
    if (!eligible && help.open) help.dismiss()
  }, [eligible, help.dismiss, help.open])

  if (!eligible) return null

  return (
    <>
      <IconButton
        ref={setTrigger}
        type="button"
        size="small"
        aria-label={t('onboarding.zoom.replay_label')}
        onClick={help.start}
        sx={{ width: 30, minWidth: 30, height: 30, color: '#111111' }}
      >
        <InfoCircle sx={{ width: 18, height: 18 }} />
      </IconButton>
      <OnboardingPanel
        open={help.open}
        anchor={anchor}
        returnFocus={trigger}
        helpOwner="zoom"
        label={t('onboarding.zoom.label')}
        onDismiss={help.dismiss}
        onTargetLost={help.dismiss}
      >
        <TText ns="energiakartta" keyName="onboarding.zoom.body" />
      </OnboardingPanel>
    </>
  )
}

export default EnergyBuildingZoomHelp
