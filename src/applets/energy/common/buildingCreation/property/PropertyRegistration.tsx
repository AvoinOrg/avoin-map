import { useEffect } from 'react'
import { useCreationController } from '../CreationProvider'
import { PROPERTY_PATHS, propertyCompletion, validateProperty } from './model'
import { PropertyDetailsForm } from 'applets/energy/components/buildingCreation/PropertyDetailsForm'

export const PropertyRegistration = () => {
  const controller = useCreationController()
  useEffect(() => {
    if (!controller) return
    const unregister = controller.registerSection({
      id: 'property',
      paths: PROPERTY_PATHS,
      available: true,
      validate: (values) => validateProperty(values, controller.purposeCatalog),
      completion: (entry) =>
        propertyCompletion(entry, controller.purposeCatalog),
      render: PropertyDetailsForm,
    })
    void controller.loadPurposeCatalog()
    return unregister
  }, [controller])
  return null
}
