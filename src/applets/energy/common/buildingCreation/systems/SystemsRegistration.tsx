import { useEffect } from 'react'
import { useCreationController } from '../CreationProvider'
import { SystemsForm } from 'applets/energy/components/buildingCreation/SystemsForm'
import { SYSTEMS_PATHS, systemsCompletion, validateSystems } from './model'

export const SystemsRegistration = () => {
  const controller = useCreationController()
  useEffect(() => {
    if (!controller) return
    const unregister = controller.registerSection({
      id: 'systems',
      paths: SYSTEMS_PATHS,
      available: true,
      validate: (values, entry) =>
        validateSystems({ values, entry, catalog: controller.hvacCatalog }),
      completion: systemsCompletion,
      render: SystemsForm,
    })
    void controller.loadHvacCatalog()
    return unregister
  }, [controller])
  return null
}
