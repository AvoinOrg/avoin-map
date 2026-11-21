import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { useEnergyLogin } from 'applets/energy/common/savedBuildings/useEnergyLogin'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'

export const EnergyLoginStatus = ({
  attempt,
}: {
  attempt: ReturnType<typeof useEnergyLogin>
}) => {
  const { t } = useTranslate('energiakartta')
  return (
    <>
      {attempt.login !== 'idle' && (
        <Box role="status">
          <TText
            ns="energiakartta"
            keyName={`saved_building.login_${attempt.login}`}
          />
        </Box>
      )}
      {attempt.login === 'pending' && (
        <Button
          onClick={attempt.cancel}
          aria-label={t('saved_building.cancel_login')}
        >
          <TText ns="energiakartta" keyName="saved_building.cancel_login" />
        </Button>
      )}
    </>
  )
}
export const EnergyLoginControls = () => {
  const attempt = useEnergyLogin()
  const { t } = useTranslate('energiakartta')
  const { retryOwnerSession, retryingOwnerSession } = useSavedBuildings()
  if (retryOwnerSession)
    return (
      <Button
        variant="contained"
        onClick={() => void retryOwnerSession()}
        disabled={retryingOwnerSession}
      >
        <TText ns="energiakartta" keyName="saved_building.retry" />
      </Button>
    )
  return (
    <>
      <Button
        variant="contained"
        onClick={() => void attempt.start()}
        disabled={attempt.login === 'pending'}
        aria-label={t('saved_building.login')}
      >
        <TText ns="energiakartta" keyName="saved_building.login" />
      </Button>
      <EnergyLoginStatus attempt={attempt} />
    </>
  )
}
