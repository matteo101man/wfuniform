import Capacitor
import StoreKit

final class UniformViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CoffeeTipPlugin())
    }
}

@objc(CoffeeTipPlugin)
final class CoffeeTipPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "CoffeeTipPlugin"
    let jsName = "CoffeeTip"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise)]
    private let productID = "com.wfuniform.configurator.coffee"
    private var updates: Task<Void, Never>?
    @MainActor private var purchasing = false

    override func load() {
        let id = productID
        updates = Task {
            // Finish deferred approvals and purchases interrupted by app termination.
            let listener = Task {
                for await update in Transaction.updates {
                    guard case .verified(let transaction) = update, transaction.productID == id else { continue }
                    await transaction.finish()
                }
            }
            await withTaskCancellationHandler {
                for await update in Transaction.unfinished {
                    if case .verified(let transaction) = update, transaction.productID == id {
                        await transaction.finish()
                    }
                }
                await listener.value
            } onCancel: {
                listener.cancel()
            }
        }
    }

    deinit { updates?.cancel() }

    @objc func purchase(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard !purchasing else { call.reject("A purchase is already in progress."); return }
            purchasing = true
            defer { purchasing = false }
            do {
                guard let product = try await Product.products(for: [productID]).first else {
                    call.reject("Tips are unavailable in this storefront."); return
                }
                switch try await product.purchase() {
                case .success(.verified(let transaction)):
                    await transaction.finish()
                    call.resolve(["status": "purchased"])
                case .success(.unverified(_, _)):
                    call.reject("The App Store could not verify this purchase.")
                case .pending: call.resolve(["status": "pending"])
                case .userCancelled: call.resolve(["status": "cancelled"])
                @unknown default: call.reject("The App Store could not complete the purchase.")
                }
            } catch {
                call.reject("The App Store could not complete the purchase. Try again later.")
            }
        }
    }
}
