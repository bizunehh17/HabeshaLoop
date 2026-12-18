import SwiftUI
import Foundation

private let endpoint = "https://qagxvvxcbezyekmsvnep.supabase.co"
private let publicKey = "sb_publishable_6LKYQ1c7pBOX0Vku_I5dBQ_9T1ezS9l"
private let brand = Color(red: 0.13, green: 0.28, blue: 0.23)
struct Listing: Codable, Identifiable {
    let id: String
    let title: String
    let category: String
    let state: String
    let city: String
    let price: String?
    let desc: String?
    let description: String?
    let address: String?
    let phone: String?
    let source: String?
    let kind: String?
    let serviceStates: [String]?
    let service_type: String?
    let created_at: String?
    var isDirectory: Bool { kind == "directory" }
    var details: String { description ?? desc ?? "" }
    var date: Date? {
        guard let raw = created_at else { return nil }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
    }
    func matches(search: String, category: String, state: String, specialty: String, days: Int, now: Date = Date()) -> Bool {
        (category.isEmpty || self.category == category) &&
        (state.isEmpty || self.state == state || serviceStates?.contains(state) == true) &&
        (specialty.isEmpty || service_type == specialty) &&
        (search.isEmpty || [title, city, details, self.category, service_type ?? ""].joined(separator: " ").localizedCaseInsensitiveContains(search)) &&
        (days == 0 || (!isDirectory && (date.map { $0 <= now && now.timeIntervalSince($0) <= Double(days)*86400 } ?? false)))
    }
}
struct Catalog: Codable {
    let states: [String: String]
    let categories: [String]
    let serviceTypes: [String]
    let directory: [Listing]
    static func load() -> Catalog {
        guard let url = Bundle.main.url(forResource: "Directory", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let catalog = try? JSONDecoder().decode(Catalog.self, from: data) else {
            return Catalog(states: [:], categories: [], serviceTypes: [], directory: [])
        }
        return catalog
    }
}
struct Account: Codable { let id: String; let email: String? }
struct Session: Codable { let access_token: String?; let user: Account? }
struct APIError: LocalizedError { let message: String; var errorDescription: String? { message } }
@MainActor final class Marketplace: ObservableObject {
    let catalog = Catalog.load()
    @Published var cloud: [Listing] = []
    @Published var session: Session?
    @Published var notice = ""
    @Published var cloudNotice = ""
    @Published var busy = false
    @Published var saved: Set<String> = []
    @Published var mine: [Listing] = []
    var all: [Listing] { cloud + catalog.directory }
    func request(_ path: String, method: String = "GET", body: [String: Any]? = nil, authenticated: Bool = false) async throws -> Data {
        guard let url = URL(string: endpoint + path) else { throw APIError(message: "Invalid request.") }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 25
        req.setValue(publicKey, forHTTPHeaderField: "apikey")
        if authenticated {
            guard let token = session?.access_token else { throw APIError(message: "Sign in first.") }
            req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        if let body = body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        req.setValue("return=minimal", forHTTPHeaderField: "Prefer")
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let raw = object?["msg"] as? String ?? object?["message"] as? String ?? object?["error_description"] as? String
            throw APIError(message: raw ?? "Request failed. Check your connection or sign in again.")
        }
        return data
    }
    func reload() async {
        do {
            let data = try await request("/rest/v1/hl_listings?select=id,title,category,state,city,price,description,service_type,created_at,hl_reviews!inner(status)&hl_reviews.status=eq.approved&order=created_at.desc&limit=250")
            cloud = try JSONDecoder().decode([Listing].self, from: data)
            cloudNotice = cloud.isEmpty ? "No approved community posts yet." : ""
        } catch { cloudNotice = "Community posts unavailable. Directory still works."; cloud = [] }
    }
    func perform(_ work: () async throws -> Void) async {
        guard !busy else { return }; busy = true; notice = ""; defer { busy = false }
        do { try await work() } catch { notice = error.localizedDescription }
    }
    func authenticate(email: String, password: String, signup: Bool) async {
        await perform {
            let path = signup ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password"
            let data = try await request(path, method: "POST", body: ["email":email,"password":password])
            let result = try JSONDecoder().decode(Session.self, from: data)
            if result.access_token != nil { session = result; notice = "Signed in."; await loadAccount() }
            else { notice = "Check your email to confirm your account, then return and sign in." }
        }
    }
    func loadAccount() async {
        guard let id = session?.user?.id else { return }
        do {
            let data = try await request("/rest/v1/hl_listings?select=id,title,category,state,city,price,description,service_type,created_at&owner_id=eq."+id+"&order=created_at.desc&limit=100", authenticated:true)
            guard session?.user?.id == id else { return }
            mine = try JSONDecoder().decode([Listing].self, from: data)
            let bookmarks = try await request("/rest/v1/hl_saved?select=listing_id", authenticated:true)
            let rows = try JSONDecoder().decode([[String:String]].self, from: bookmarks)
            guard session?.user?.id == id else { return }
            saved = Set(rows.compactMap { $0["listing_id"] })
        } catch { notice = "Could not refresh account information." }
    }
    func signOut() async {
        _ = try? await request("/auth/v1/logout", method:"POST", authenticated:true)
        session = nil; saved = []; mine = []; notice = "Signed out."
    }
    func submit(title:String, category:String, state:String, city:String, specialty:String, price:String, description:String) async {
        await perform {
            var body: [String: Any] = ["title":title,"category":category,"state":state,"city":city,"price":price,"description":description]
            if category == "Professional Services" { body["service_type"] = specialty }
            _ = try await request("/rest/v1/hl_listings",method:"POST",body:body,authenticated:true)
            await loadAccount(); notice = "Submitted for moderation. It will appear after approval."
        }
    }
    func save(_ id: String) async {
        await perform {
            if saved.contains(id) {
                _ = try await request("/rest/v1/hl_saved?listing_id=eq."+id,method:"DELETE",authenticated:true)
                saved.remove(id)
            } else {
                _ = try await request("/rest/v1/hl_saved",method:"POST",body:["listing_id":id],authenticated:true)
                saved.insert(id)
            }
        }
    }
    func report(_ id: String, reason: String) async {
        await perform {
            _ = try await request("/rest/v1/hl_reports",method:"POST",body:["listing_id":id,"reason":reason],authenticated:true)
            notice = "Report sent for moderation."
        }
    }
    func deleteAccount() async {
        await perform {
            let data = try await request("/functions/v1/hl-delete-account",method:"POST",body:["confirmation":"DELETE MY ACCOUNT"],authenticated:true)
            let result = try JSONDecoder().decode([String:Bool].self,from:data)
            guard result["deleted"] == true else { throw APIError(message:"Account deletion did not complete.") }
            session=nil; mine=[]; saved=[]; notice="Account deleted."
        }
    }
}
@main struct HabeshaLoopApp: App {
    @StateObject private var model = Marketplace()
    var body: some Scene {
        WindowGroup { RootView().environmentObject(model).tint(brand) }
    }
}
struct RootView: View {
    var body: some View {
        TabView {
            NavigationStack { BrowseView() }.tabItem { Label("Explore",systemImage:"magnifyingglass") }
            NavigationStack { PostView() }.tabItem { Label("Post",systemImage:"plus.circle") }
            NavigationStack { AccountView() }.tabItem { Label("Account",systemImage:"person.crop.circle") }
        }
    }
}
struct BrowseView: View {
    @EnvironmentObject var model: Marketplace
    @State private var search=""
    @State private var category=""
    @State private var state=""
    @State private var specialty=""
    @State private var days=0
    var rows: [Listing] { model.all.filter { $0.matches(search:search,category:category,state:state,specialty:specialty,days:days) } }
    var body: some View {
        List {
            Section {
                VStack(alignment:.leading,spacing:4) {
                    Text("Your community, closer.").font(.title2.bold()).foregroundStyle(brand)
                    Text("Discover Ethiopian and Eritrean businesses and community posts.").font(.subheadline)
                    Text("Private beta · no payments").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                }.padding(.vertical,6)
                Picker("Category",selection:$category) {
                    Text("All categories").tag("")
                    ForEach(model.catalog.categories,id:\.self) { Text($0).tag($0) }
                }.onChange(of:category) { _ in specialty="" }
                if category == "Professional Services" {
                    Picker("Specialty",selection:$specialty) {
                        Text("All specialties").tag("")
                        ForEach(model.catalog.serviceTypes,id:\.self) { Text($0).tag($0) }
                    }
                }
                Picker("State",selection:$state) {
                    Text("All states").tag("")
                    ForEach(model.catalog.states.keys.sorted(),id:\.self) { Text(model.catalog.states[$0] ?? $0).tag($0) }
                }
                Picker("Post date",selection:$days) {
                    Text("Any time").tag(0); Text("Last 24 hours").tag(1); Text("Last 7 days").tag(7); Text("Last 30 days").tag(30); Text("Last 60 days").tag(60)
                }
            }
            Section("\(rows.count) results") {
                if !model.cloudNotice.isEmpty { Text(model.cloudNotice).font(.caption).foregroundStyle(.secondary) }
                if rows.isEmpty { Text("No matching listings. Try changing your filters.") }
                ForEach(rows) { item in
                    NavigationLink { ListingDetail(item:item) } label: {
                        VStack(alignment:.leading,spacing:5) {
                            Text(item.category).font(.caption.weight(.semibold)).foregroundStyle(brand)
                            Text(item.title).font(.headline)
                            Text(item.city + " · " + (item.isDirectory ? "Directory" : "Community post")).font(.subheadline).foregroundStyle(.secondary)
                            if let price=item.price,!price.isEmpty { Text(price).font(.subheadline.bold()) }
                        }.padding(.vertical,5)
                    }
                }
            }
        }.navigationTitle("HabeshaLoop").searchable(text:$search,prompt:"Search listings").task { await model.reload() }.refreshable { await model.reload() }
    }
}
struct ListingDetail: View {
    let item: Listing
    @EnvironmentObject var model: Marketplace
    @State private var reason=""
    var body: some View {
        Form {
            Section {
                Text(item.title).font(.title2.bold()); Text(item.category); Text(item.city)
                if let specialty=item.service_type { Text(specialty) }
                if let price=item.price,!price.isEmpty { Text(price).font(.headline) }
                Text(item.details)
                if let a=item.address,!a.isEmpty { Text(a) }
                if let p=item.phone,!p.isEmpty { Text(p) }
                if let source=item.source, let url=URL(string:source),url.scheme=="https" { Link("Business website",destination:url) }
                if let date=item.date { Text(date.formatted(date:.abbreviated,time:.shortened)) }
            }
            if !item.isDirectory && model.session != nil {
                Section {
                    Button(model.saved.contains(item.id) ? "Remove saved listing" : "Save listing") { Task { await model.save(item.id) } }.disabled(model.busy)
                    TextField("Reason for report",text:$reason)
                    Button("Report listing",role:.destructive) { Task { await model.report(item.id,reason:reason) } }.disabled(reason.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || reason.count>500 || model.busy)
                }
            }
            if !model.notice.isEmpty { Text(model.notice).foregroundStyle(.secondary) }
        }.navigationTitle("Listing details").navigationBarTitleDisplayMode(.inline)
    }
}
struct PostView: View {
    @EnvironmentObject var model: Marketplace
    @State private var title=""
    @State private var category="Services"
    @State private var state="MD"
    @State private var city=""
    @State private var specialty=""
    @State private var price=""
    @State private var description=""
    var valid: Bool { !title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && title.count<=80 && !city.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && city.count<=60 && !description.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && description.count<=1000 && price.count<=50 && (category != "Professional Services" || !specialty.isEmpty) }
    var body: some View {
        Form {
            if model.session == nil { Text("Sign in from Account to post a community listing.") }
            else {
                Section("New listing") {
                    TextField("Title",text:$title)
                    Picker("Category",selection:$category) { ForEach(model.catalog.categories,id:\.self) { Text($0).tag($0) } }
                    if category=="Professional Services" { Picker("Specialty",selection:$specialty) { Text("Select specialty").tag(""); ForEach(model.catalog.serviceTypes,id:\.self) { Text($0).tag($0) } } }
                    Picker("State",selection:$state) { ForEach(model.catalog.states.keys.sorted(),id:\.self) { Text(model.catalog.states[$0] ?? $0).tag($0) } }
                    TextField("City",text:$city); TextField("Price or quote",text:$price)
                    TextField("Description",text:$description,axis:.vertical).lineLimit(3...6)
                    Text("Listings require moderation before they become public. Do not include sensitive personal details.").font(.caption)
                    Button("Submit for review") { Task { await model.submit(title:title,category:category,state:state,city:city,specialty:specialty,price:price,description:description); if model.notice.hasPrefix("Submitted") { title="";city="";price="";description="" } } }.disabled(!valid || model.busy)
                }
                if !model.notice.isEmpty { Text(model.notice) }
            }
        }.navigationTitle("Post an ad")
    }
}
struct AccountView: View {
    @EnvironmentObject var model: Marketplace
    @State private var email=""
    @State private var password=""
    @State private var verify=""
    @State private var signup=false
    @State private var confirmDelete=false
    var body: some View {
        Form {
            if model.session == nil {
                Section("HabeshaLoop account") {
                    Picker("Action",selection:$signup) { Text("Sign in").tag(false); Text("Sign up").tag(true) }.pickerStyle(.segmented)
                    TextField("Email",text:$email).keyboardType(.emailAddress).textContentType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField("Password",text:$password).textContentType(signup ? .newPassword : .password)
                    if signup { SecureField("Confirm password",text:$verify).textContentType(.newPassword) }
                    Button(signup ? "Create account" : "Sign in") { Task { await model.authenticate(email:email.trimmingCharacters(in:.whitespacesAndNewlines),password:password,signup:signup); password="";verify="" } }.disabled(model.busy || !email.contains("@") || password.isEmpty || (signup && (password.count<8 || password != verify)))
                    Text("Test sessions are held only in memory. Email confirmation may open in your browser; then return to the app.").font(.caption)
                }
            } else {
                Section("Signed in") {
                    Text(model.session?.user?.email ?? "HabeshaLoop account")
                    Button("Sign out") { Task { await model.signOut() } }.disabled(model.busy)
                    Button("Delete account",role:.destructive) { confirmDelete=true }.disabled(model.busy)
                }
                Section("My listings") { if model.mine.isEmpty { Text("No listings yet.") }; ForEach(model.mine){ Text($0.title) } }
                Section("Saved posts") { let items=model.cloud.filter{model.saved.contains($0.id)}; if items.isEmpty { Text("No saved community posts.") }; ForEach(items){ item in NavigationLink(item.title){ ListingDetail(item:item) } } }
            }
            if !model.notice.isEmpty { Text(model.notice).foregroundStyle(.secondary) }
            Section("Beta information") { Text("Payments, images, messaging and Google sign-in are not enabled in this native test build. Do not use real payment or sensitive personal information.").font(.footnote) }
        }.navigationTitle("Account").confirmationDialog("Permanently delete your account and associated data?",isPresented:$confirmDelete,titleVisibility:.visible){ Button("Delete permanently",role:.destructive){Task{await model.deleteAccount()}}; Button("Cancel",role:.cancel){} }
    }
}
